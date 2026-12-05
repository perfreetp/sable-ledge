/**
 * SceneManager —— Babylon.js 三维场景封装。
 *
 * 职责：
 *  - 海底地形网格（按水深着色 + 法线）、Marching Squares 等深线；
 *  - 三层沿等深线流向箭头（颜色与颗粒层一致）、浮标站、海面；
 *  - 自定义 ShaderMaterial 点精灵颗粒场（动态缓冲，每帧从 Simulation 上传）；
 *  - 源区 / 框选区域的贴地矩形与高亮；
 *  - 框选拖拽的地形拾取；自由 / 俯视 / 跟随三种相机（含颗粒轨迹线）；
 *  - 截图与渲染循环所需的 render()。
 */
import {
  Engine,
  Scene,
  ArcRotateCamera,
  Vector3,
  Color3,
  Color4,
  HemisphericLight,
  DirectionalLight,
  MeshBuilder,
  Mesh,
  StandardMaterial,
  ShaderMaterial,
  VertexBuffer,
  VertexData,
  CreateLineSystem,
  PointerEventTypes,
  type LinesMesh,
  type PointerInfo,
  type AbstractMesh,
} from '@babylonjs/core';
import type { AppState, CameraMode, DensityRegion, LayerId } from '../core/types';
import { Simulation } from '../sim/simulation';
import {
  DOMAIN,
  SOURCE_ZONE,
  depthColor,
  type ContourSegment,
} from '../sim/terrain';
import { createBuoyStations } from '../sim/currentField';
import {
  INDEX_LAYER,
  LAYER_COLORS,
  LAYER_POINT_SIZE,
  MAX_PARTICLES,
} from '../sim/particles';

export interface RegionRect {
  xmin: number;
  xmax: number;
  zmin: number;
  zmax: number;
}

const GRAIN_VERTEX = `
attribute vec3 position;
attribute vec4 color;
attribute float size;
uniform mat4 worldViewProjection;
uniform float uPixelScale;
varying vec4 vColor;
void main() {
  vColor = color;
  vec4 clip = worldViewProjection * vec4(position, 1.0);
  gl_Position = clip;
  float dist = max(1.0, clip.w);
  gl_PointSize = clamp(size * uPixelScale / dist, 1.2, 13.0);
}
`;

const GRAIN_FRAGMENT = `
precision mediump float;
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  float a = smoothstep(0.5, 0.10, d);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}
`;

export class SceneManager {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly sim = new Simulation();

  onRegionDrawn: ((rect: RegionRect) => void) | null = null;
  onUserInteract: (() => void) | null = null;
  followLabel = '';

  private readonly canvas: HTMLCanvasElement;
  private terrainMesh!: Mesh;
  private contourMinor!: LinesMesh;
  private contourMajor!: LinesMesh;
  private glyphMeshes: Record<LayerId, LinesMesh> | null = null;
  private waterMesh!: Mesh;
  private buoyMeshes: AbstractMesh[] = [];

  private particleMesh!: Mesh;
  private particleMat!: ShaderMaterial;
  private readonly gpuPos = new Float32Array(MAX_PARTICLES * 3);
  private readonly gpuCol = new Float32Array(MAX_PARTICLES * 4);
  private readonly gpuSize = new Float32Array(MAX_PARTICLES);
  private layerVisible: Record<LayerId, boolean> = {
    surface: true,
    mid: true,
    bottom: true,
  };

  private regionVisuals = new Map<string, { fill: Mesh; line: LinesMesh }>();
  private sourceVisual!: { fill: Mesh; line: LinesMesh };
  private boxFillMat!: StandardMaterial;
  private boxPreview: { fill: Mesh; line: LinesMesh } | null = null;
  private boxDrag: { x0: number; z0: number; x1: number; z1: number } | null = null;
  private boxMode = false;
  private lastPointer = { x: 0, y: 0, down: false, moved: false };

  private cameraMode: CameraMode = 'orbit';
  private modeCamPos = new Vector3();
  private modeCamTarget = new Vector3();

  private followSlot = -1;
  private followTrail: Vector3[] = [];
  private trailMesh: LinesMesh | null = null;
  private followMarker!: Mesh;

  private readonly resizeHandler = (): void => this.engine.resize();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      antialias: true,
      stencil: false,
      powerPreference: 'high-performance',
    }, true);

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.016, 0.045, 0.08, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.00011;
    this.scene.fogColor = new Color3(0.031, 0.09, 0.16);

    this.camera = new ArcRotateCamera(
      'mainCam',
      0.72,
      0.78,
      1520,
      new Vector3(0, -50, 0),
      this.scene,
    );
    this.camera.fov = 0.78;
    this.camera.minZ = 1;
    this.camera.maxZ = 8000;
    this.camera.lowerRadiusLimit = 160;
    this.camera.upperRadiusLimit = 3000;
    this.camera.lowerBetaLimit = 0.12;
    this.camera.upperBetaLimit = Math.PI / 2 - 0.015;
    this.camera.wheelDeltaPercentage = 0.012;
    this.camera.inertia = 0.82;
    this.camera.attachControl();

    this.buildLights();
    this.buildTerrain();
    this.buildContours();
    this.buildSourceZone();
    this.buildBuoys();
    this.buildWater();
    this.buildGlyphs();
    this.buildParticles();
    this.buildFollowMarker();
    this.buildBoxPreviewMaterials();
    this.bindPointer();

    window.addEventListener('resize', this.resizeHandler);
  }

  // ------------------------------------------------------------- 场景构建

  private buildLights(): void {
    const hemi = new HemisphericLight('hemi', new Vector3(0.25, 1, 0.18), this.scene);
    hemi.intensity = 1.35;
    hemi.diffuse = Color3.FromHexString('#dcf2ff');
    hemi.groundColor = Color3.FromHexString('#10243a');
    hemi.specular = Color3.Black();

    const sun = new DirectionalLight('sun', new Vector3(0.45, -1, 0.35), this.scene);
    sun.intensity = 1.05;
    sun.diffuse = Color3.FromHexString('#fff3dc');
  }

  private buildTerrain(): void {
    const t = this.sim.terrain;
    const terrain = MeshBuilder.CreateGround(
      'seabed',
      {
        width: DOMAIN.xmax - DOMAIN.xmin,
        height: DOMAIN.zmax - DOMAIN.zmin,
        subdivisionsX: t.nx - 1,
        subdivisionsY: t.nz - 1,
      },
      this.scene,
    );
    const positions = new Float32Array(t.nx * t.nz * 3);
    const colors = new Float32Array(t.nx * t.nz * 4);
    for (let iz = 0; iz < t.nz; iz++) {
      const z = t.zAt(iz);
      for (let ix = 0; ix < t.nx; ix++) {
        const x = t.xAt(ix);
        const i = iz * t.nx + ix;
        const d = t.depth[i];
        positions[i * 3] = x;
        positions[i * 3 + 1] = -d;
        positions[i * 3 + 2] = z;
        const [r, g, b] = depthColor(d);
        colors[i * 4] = r;
        colors[i * 4 + 1] = g;
        colors[i * 4 + 2] = b;
        colors[i * 4 + 3] = 1;
      }
    }
    const indices = terrain.getIndices() ?? [];
    const normals = new Array<number>(positions.length).fill(0);
    VertexData.ComputeNormals(positions, indices, normals);
    terrain.setVerticesData(VertexBuffer.PositionKind, positions, false);
    terrain.setVerticesData(VertexBuffer.NormalKind, normals, false);
    terrain.setVerticesData(VertexBuffer.ColorKind, colors, false);

    const mat = new StandardMaterial('terrainMat', this.scene);
    mat.diffuseColor = Color3.White();
    mat.emissiveColor = new Color3(0.018, 0.055, 0.1);
    mat.specularColor = new Color3(0.04, 0.06, 0.09);
    mat.specularPower = 20;
    // Babylon 9：网格 useVertexColors 默认开启，存在 Color 缓冲即自动启用顶点色
    terrain.useVertexColors = true;
    terrain.material = mat;
    terrain.isPickable = true;
    this.terrainMesh = terrain;
  }

  private buildContours(): void {
    const minorLevels: number[] = [];
    const majorLevels = [40, 80, 120, 160, 200, 240];
    for (let l = 20; l <= 260; l += 20) {
      if (l % 40 !== 0) minorLevels.push(l);
    }
    const minorSegs = this.sim.terrain.contours(minorLevels);
    const majorSegs = this.sim.terrain.contours(majorLevels);
    this.contourMinor = this.createSegmentLines('contour-minor', minorSegs, '#5fa8cf', 0.16, 1.0);
    this.contourMajor = this.createSegmentLines('contour-major', majorSegs, '#bfe9ff', 0.42, 1.2);
  }

  /**
   * 用 LineSystem 绘制一组彼此独立的线段。
   * 注意：Babylon 的 CreateLines 会把 points 当作一条连续折线，
   * 因此独立线段必须走 CreateLineSystem({ lines: [[a,b], ...] })。
   */
  private createSegmentLines(
    name: string,
    segs: ContourSegment[],
    hex: string,
    alpha: number,
    yOffset: number,
  ): LinesMesh {
    const lines: Vector3[][] = segs.map((s) => [
      new Vector3(s.x1, -s.level + yOffset, s.z1),
      new Vector3(s.x2, -s.level + yOffset, s.z2),
    ]);
    const mesh = CreateLineSystem(name, { lines }, this.scene);
    mesh.color = Color3.FromHexString(hex);
    mesh.alpha = alpha;
    mesh.isPickable = false;
    return mesh;
  }

  /** 贴地矩形可视化（半透明填充 + 沿地形起伏的边线） */
  private buildRectVisual(
    rect: RegionRect,
    colorHex: string,
    fillAlpha: number,
    name: string,
    fillMaterial?: StandardMaterial,
  ): { fill: Mesh; line: LinesMesh } {
    const t = this.sim.terrain;
    const cx = (rect.xmin + rect.xmax) / 2;
    const cz = (rect.zmin + rect.zmax) / 2;
    const w = Math.max(1, rect.xmax - rect.xmin);
    const d = Math.max(1, rect.zmax - rect.zmin);

    const fill = MeshBuilder.CreateGround(
      `${name}-fill`,
      { width: w, height: d, subdivisionsX: 16, subdivisionsY: 12 },
      this.scene,
    );
    fill.position.set(cx, 0, cz);
    const fp = fill.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < fp.length / 3; i++) {
      const wx = cx + fp[i * 3];
      const wz = cz + fp[i * 3 + 2];
      fp[i * 3 + 1] = t.yAt(wx, wz) + 1.5;
    }
    fill.updateVerticesData(VertexBuffer.PositionKind, fp);
    if (fillMaterial) {
      fill.material = fillMaterial;
    } else {
      const m = new StandardMaterial(`${name}-fillMat`, this.scene);
      m.emissiveColor = Color3.FromHexString(colorHex);
      m.disableLighting = true;
      m.alpha = fillAlpha;
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      fill.material = m;
    }
    fill.isPickable = false;

    // 沿周长每 ~8m 采样，边线贴地
    const perimeter: Vector3[] = [];
    const edgeSample = (
      ax: number, az: number, bx: number, bz: number,
    ): void => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.ceil(len / 8));
      for (let k = 0; k <= n; k++) {
        const u = k / n;
        const x = ax + (bx - ax) * u;
        const z = az + (bz - az) * u;
        perimeter.push(new Vector3(x, t.yAt(x, z) + 1.8, z));
      }
    };
    edgeSample(rect.xmin, rect.zmin, rect.xmax, rect.zmin);
    edgeSample(rect.xmax, rect.zmin, rect.xmax, rect.zmax);
    edgeSample(rect.xmax, rect.zmax, rect.xmin, rect.zmax);
    edgeSample(rect.xmin, rect.zmax, rect.xmin, rect.zmin);
    // perimeter 本身是一条闭合有序折线（角点有重复），直接作为单条折线绘制
    const line = MeshBuilder.CreateLines(`${name}-line`, { points: perimeter }, this.scene);
    line.color = Color3.FromHexString(colorHex);
    line.alpha = 0.95;
    line.isPickable = false;
    return { fill, line };
  }

  private buildSourceZone(): void {
    const rect: RegionRect = {
      xmin: SOURCE_ZONE.cx - SOURCE_ZONE.hx,
      xmax: SOURCE_ZONE.cx + SOURCE_ZONE.hx,
      zmin: SOURCE_ZONE.cz - SOURCE_ZONE.hz,
      zmax: SOURCE_ZONE.cz + SOURCE_ZONE.hz,
    };
    this.sourceVisual = this.buildRectVisual(rect, '#34d399', 0.1, 'source-zone');
  }

  private buildBuoys(): void {
    const stations = createBuoyStations(this.sim.terrain);
    for (const st of stations) {
      const mooring = MeshBuilder.CreateLines(
        `mooring-${st.id}`,
        {
          points: [
            new Vector3(st.x, 0.8, st.z),
            new Vector3(st.x, -st.depth + 1.6, st.z),
          ],
        },
        this.scene,
      );
      mooring.color = Color3.FromHexString('#4fa8d8');
      mooring.alpha = 0.28;
      mooring.isPickable = false;
      this.buoyMeshes.push(mooring);

      const mastMat = new StandardMaterial(`mastMat-${st.id}`, this.scene);
      mastMat.diffuseColor = Color3.FromHexString('#b91c1c');
      mastMat.emissiveColor = Color3.FromHexString('#7f1d1d');
      mastMat.specularColor = Color3.Black();
      const mast = MeshBuilder.CreateCylinder(
        `mast-${st.id}`,
        { height: 7, diameter: 1.2, tessellation: 10 },
        this.scene,
      );
      mast.position.set(st.x, 3.6, st.z);
      mast.material = mastMat;
      mast.isPickable = false;
      this.buoyMeshes.push(mast);

      const floatMat = new StandardMaterial(`floatMat-${st.id}`, this.scene);
      floatMat.emissiveColor = Color3.FromHexString('#f87171');
      floatMat.disableLighting = true;
      const float = MeshBuilder.CreateSphere(
        `float-${st.id}`,
        { diameter: 3.4, segments: 14 },
        this.scene,
      );
      float.position.set(st.x, 7.6, st.z);
      float.material = floatMat;
      float.isPickable = false;
      this.buoyMeshes.push(float);
    }
  }

  private buildWater(): void {
    const water = MeshBuilder.CreatePlane('water-surface', { width: 1500, height: 1250 }, this.scene);
    water.rotation.x = Math.PI / 2;
    water.position.y = 0;
    const mat = new StandardMaterial('waterMat', this.scene);
    mat.emissiveColor = new Color3(0.05, 0.3, 0.52);
    mat.disableLighting = true;
    mat.alpha = 0.1;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    water.material = mat;
    water.isPickable = false;
    this.waterMesh = water;
  }

  /** 三层流向箭头：在粗网格节点上采样等深线切向，箭头贴地并按层略微抬升 */
  private buildGlyphs(): void {
    const t = this.sim.terrain;
    const layerOrder: LayerId[] = ['surface', 'mid', 'bottom'];
    const offsets: Record<LayerId, number> = { surface: 3.6, mid: 2.4, bottom: 1.3 };
    const lengths: Record<LayerId, number> = { surface: 16, mid: 14, bottom: 12 };
    const alphas: Record<LayerId, number> = { surface: 0.6, mid: 0.62, bottom: 0.55 };
    this.glyphMeshes = {} as Record<LayerId, LinesMesh>;

    for (const id of layerOrder) {
      const lines: Vector3[][] = [];
      const node = { dx: 0, dz: 0 };
      const stride = 12;
      for (let iz = 6; iz < t.nz - 6; iz += stride) {
        for (let ix = 6; ix < t.nx - 6; ix += stride) {
          this.sim.field.sampleNode(id, ix, iz, node);
          const cx = t.xAt(ix);
          const cz = t.zAt(iz);
          const len = lengths[id];
          const yOf = (x: number, z: number): number =>
            -t.sample(x, z) + offsets[id] + 0.4;
          const tx = node.dx;
          const tz = node.dz;
          const tailX = cx - tx * len * 0.5;
          const tailZ = cz - tz * len * 0.5;
          const headX = cx + tx * len * 0.5;
          const headZ = cz + tz * len * 0.5;
          const hl = 4.2;
          const hw = 2.0;
          // 垂直于流向的单位向量 (-tz, tx)
          const px = -tz;
          const pz = tx;
          const wing1X = headX - tx * hl + px * hw;
          const wing1Z = headZ - tz * hl + pz * hw;
          const wing2X = headX - tx * hl - px * hw;
          const wing2Z = headZ - tz * hl - pz * hw;

          const seg = (
            ax: number, az: number, bx: number, bz: number,
          ): void => {
            lines.push([
              new Vector3(ax, yOf(ax, az), az),
              new Vector3(bx, yOf(bx, bz), bz),
            ]);
          };
          seg(tailX, tailZ, headX, headZ);
          seg(headX, headZ, wing1X, wing1Z);
          seg(headX, headZ, wing2X, wing2Z);
        }
      }
      const mesh = CreateLineSystem(`glyph-${id}`, { lines }, this.scene);
      mesh.color = Color3.FromHexString(LAYER_COLORS_HEX[id]);
      mesh.alpha = alphas[id];
      mesh.isPickable = false;
      this.glyphMeshes[id] = mesh;
    }
  }

  private buildParticles(): void {
    const mesh = new Mesh('grain-field', this.scene);
    mesh.setVerticesData(VertexBuffer.PositionKind, this.gpuPos, true);
    mesh.setVerticesData(VertexBuffer.ColorKind, this.gpuCol, true);
    // 自定义 size 属性为单浮点，必须显式给出 stride=1（Babylon 9 不再为自定义 kind 推断步长）
    mesh.setVerticesData('size', this.gpuSize, true, 1);
    mesh.setIndices([]); // 空索引缓冲 + 全局 SubMesh；PointFillMode 走 drawArrays
    const mat = new ShaderMaterial(
      'grainShader',
      this.scene,
      { vertexSource: GRAIN_VERTEX, fragmentSource: GRAIN_FRAGMENT },
      {
        attributes: ['position', 'color', 'size'],
        uniforms: ['worldViewProjection', 'uPixelScale'],
        needAlphaBlending: true,
        needAlphaTesting: false,
      },
    );
    mat.pointsCloud = true;
    mat.backFaceCulling = false;
    mat.setFloat('uPixelScale', this.pixelScale());
    mesh.material = mat;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    this.particleMesh = mesh;
    this.particleMat = mat;
  }

  private buildFollowMarker(): void {
    const marker = MeshBuilder.CreateSphere(
      'follow-marker',
      { diameter: 5, segments: 16 },
      this.scene,
    );
    const mat = new StandardMaterial('followMarkerMat', this.scene);
    mat.emissiveColor = Color3.FromHexString('#fde68a');
    mat.disableLighting = true;
    marker.material = mat;
    marker.setEnabled(false);
    marker.isPickable = false;
    this.followMarker = marker;
  }

  private buildBoxPreviewMaterials(): void {
    this.boxFillMat = new StandardMaterial('boxPreviewMat', this.scene);
    this.boxFillMat.emissiveColor = Color3.FromHexString('#f59e0b');
    this.boxFillMat.disableLighting = true;
    this.boxFillMat.alpha = 0.14;
    this.boxFillMat.backFaceCulling = false;
    this.boxFillMat.disableDepthWrite = true;
  }

  // ------------------------------------------------------------- 交互拾取

  private bindPointer(): void {
    this.scene.onPointerObservable.add((info: PointerInfo) => {
      const ev = info.event as PointerEvent;
      if (info.type === PointerEventTypes.POINTERDOWN) {
        this.lastPointer = { x: ev.clientX, y: ev.clientY, down: true, moved: false };
        if (this.boxMode && ev.button === 0) {
          const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY, (m) => m === this.terrainMesh);
          if (pick?.hit && pick.pickedPoint) {
            this.boxDrag = {
              x0: pick.pickedPoint.x,
              z0: pick.pickedPoint.z,
              x1: pick.pickedPoint.x,
              z1: pick.pickedPoint.z,
            };
          }
        }
      } else if (info.type === PointerEventTypes.POINTERMOVE) {
        if (this.lastPointer.down) {
          const dx = ev.clientX - this.lastPointer.x;
          const dy = ev.clientY - this.lastPointer.y;
          if (Math.hypot(dx, dy) > 7) {
            this.lastPointer.moved = true;
            if (!this.boxMode && this.cameraMode !== 'orbit') {
              this.onUserInteract?.();
            }
          }
        }
        if (this.boxMode && this.boxDrag) {
          const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY, (m) => m === this.terrainMesh);
          if (pick?.hit && pick.pickedPoint) {
            this.boxDrag.x1 = pick.pickedPoint.x;
            this.boxDrag.z1 = pick.pickedPoint.z;
            this.refreshBoxPreview();
          }
        }
      } else if (info.type === PointerEventTypes.POINTERUP) {
        if (this.boxMode && this.boxDrag) {
          const r = this.normalizeRect(this.boxDrag);
          const w = r.xmax - r.xmin;
          const d = r.zmax - r.zmin;
          if (this.lastPointer.moved && w > 14 && d > 14) {
            this.onRegionDrawn?.(r);
          }
          this.boxDrag = null;
          this.hideBoxPreview();
        }
        this.lastPointer.down = false;
      }
    });
  }

  private normalizeRect(b: { x0: number; z0: number; x1: number; z1: number }): RegionRect {
    return {
      xmin: Math.min(b.x0, b.x1),
      xmax: Math.max(b.x0, b.x1),
      zmin: Math.min(b.z0, b.z1),
      zmax: Math.max(b.z0, b.z1),
    };
  }

  private refreshBoxPreview(): void {
    if (!this.boxDrag) return;
    const rect = this.normalizeRect(this.boxDrag);
    if (this.boxPreview) {
      this.boxPreview.fill.dispose();
      this.boxPreview.line.dispose();
    }
    this.boxPreview = this.buildRectVisual(rect, '#fbbf24', 0.14, 'box-preview', this.boxFillMat);
  }

  private hideBoxPreview(): void {
    if (this.boxPreview) {
      this.boxPreview.fill.dispose();
      this.boxPreview.line.dispose();
      this.boxPreview = null;
    }
  }

  setBoxMode(on: boolean): void {
    this.boxMode = on;
    if (on) {
      this.camera.detachControl();
      this.canvas.classList.add('box-cursor');
    } else {
      if (this.cameraMode === 'orbit') this.camera.attachControl();
      this.canvas.classList.remove('box-cursor');
      this.hideBoxPreview();
      this.boxDrag = null;
    }
  }

  // ------------------------------------------------------------- 区域可视化

  addRegionVisual(region: DensityRegion): void {
    if (this.regionVisuals.has(region.id)) return;
    const v = this.buildRectVisual(
      region,
      region.color,
      0.1,
      `region-${region.id}`,
    );
    this.regionVisuals.set(region.id, v);
  }

  removeRegionVisual(id: string): void {
    const v = this.regionVisuals.get(id);
    if (v) {
      v.fill.dispose();
      v.line.dispose();
      this.regionVisuals.delete(id);
    }
  }

  setSelectedRegion(id: string | null): void {
    for (const [rid, v] of this.regionVisuals) {
      const selected = rid === id;
      v.line.color = Color3.FromHexString(selected ? '#fde68a' : this.regionColor(rid));
      v.line.alpha = selected ? 1 : 0.95;
    }
  }

  private regionColor(id: string): string {
    // 与 RegionPanel 调色板保持一致的简单回退
    const palette = ['#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#facc15', '#fb923c'];
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }

  // ------------------------------------------------------------- 状态同步

  applyState(state: AppState): void {
    this.sim.syncFromState(state);
    this.sim.syncRegions(state.regions);

    if (this.contourMinor) this.contourMinor.setEnabled(state.showContours);
    if (this.contourMajor) this.contourMajor.setEnabled(state.showContours);
    if (this.waterMesh) this.waterMesh.setEnabled(state.showWater);
    for (const m of this.buoyMeshes) m.setEnabled(state.showBuoys);

    for (const l of state.layers) {
      this.layerVisible[l.id] = l.particlesVisible;
      this.glyphMeshes?.[l.id]?.setEnabled(l.glyphsVisible);
    }
    this.setSelectedRegion(state.selectedRegionId);
  }

  // ------------------------------------------------------------- 相机模式

  setCameraMode(mode: CameraMode): void {
    if (mode === this.cameraMode && mode !== 'follow') return;
    this.cameraMode = mode;
    if (mode === 'orbit') {
      if (!this.boxMode) this.camera.attachControl();
      this.followMarker.setEnabled(false);
      this.followSlot = -1;
      this.followLabel = '';
    } else {
      this.camera.detachControl();
      this.modeCamPos.copyFrom(this.camera.position);
      this.modeCamTarget.copyFrom(this.camera.target);
      if (mode === 'follow') this.beginFollow();
    }
  }

  private beginFollow(): void {
    this.followTrail = [];
    this.disposeTrail();
    this.followSlot = this.pickFollowSlot();
    this.followMarker.setEnabled(this.followSlot >= 0);
    if (this.followSlot >= 0) {
      const p = this.particleWorldPosition(this.followSlot);
      this.modeCamTarget.copyFrom(p);
      this.modeCamPos.copyFrom(p).addInPlace(new Vector3(-18, 16, -18));
      this.followMarker.position.copyFrom(p);
      this.updateFollowLabel();
    }
  }

  private pickFollowSlot(): number {
    const p = this.sim.particles;
    // 优先中年层、已运动一段的颗粒
    let fallback = -1;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!p.active[i]) continue;
      if (p.layer[i] === 1 && p.age[i] > 25) return i;
      if (fallback < 0 && p.age[i] > 10) fallback = i;
    }
    return fallback;
  }

  private updateFollowLabel(): void {
    if (this.followSlot < 0) {
      this.followLabel = '';
      return;
    }
    const li = INDEX_LAYER[this.sim.particles.layer[this.followSlot]];
    const name = li === 'surface' ? '表层' : li === 'mid' ? '中层' : '底层';
    this.followLabel = `跟随${name}颗粒 #${this.followSlot.toString(16).padStart(4, '0').toUpperCase()} · 轨迹已记录`;
  }

  private particleY(layerId: LayerId, x: number, z: number): number {
    const d = this.sim.terrain.sample(x, z);
    if (layerId === 'surface') return -3.2;
    if (layerId === 'mid') return -d * 0.5;
    return -d + 2.4;
  }

  private particleWorldPosition(slot: number): Vector3 {
    const p = this.sim.particles;
    const id = INDEX_LAYER[p.layer[slot]];
    const x = p.px[slot];
    const z = p.pz[slot];
    return new Vector3(x, this.particleY(id, x, z), z);
  }

  /** 每帧相机更新（在渲染前调用） */
  updateCamera(dt: number): void {
    if (this.cameraMode === 'orbit') return;
    const k = 1 - Math.exp(-dt * 3.2);

    if (this.cameraMode === 'top') {
      const target = new Vector3(0, -55, 0);
      const pos = new Vector3(0, 1430, 270);
      Vector3.LerpToRef(this.modeCamTarget, target, k, this.modeCamTarget);
      Vector3.LerpToRef(this.modeCamPos, pos, k, this.modeCamPos);
      this.camera.setTarget(this.modeCamTarget);
      this.camera.setPosition(this.modeCamPos);
      return;
    }

    // follow
    const p = this.sim.particles;
    if (this.followSlot < 0 || p.active[this.followSlot] === 0) {
      this.followSlot = this.pickFollowSlot();
      this.followTrail = [];
      this.disposeTrail();
      if (this.followSlot >= 0) this.updateFollowLabel();
    }
    if (this.followSlot < 0) return;

    const slot = this.followSlot;
    const wp = this.particleWorldPosition(slot);
    this.followMarker.position.copyFrom(wp);

    const layerId = INDEX_LAYER[p.layer[slot]];
    const dir = { dx: 0, dz: 0 };
    this.sim.field.sample(layerId, wp.x, wp.z, dir);
    // 相机在颗粒来流方向的后上方（保持足够距离以看见轨迹与地形 context）
    const desiredPos = new Vector3(
      wp.x - dir.dx * 44,
      wp.y + 26,
      wp.z - dir.dz * 44,
    );
    Vector3.LerpToRef(this.modeCamTarget, wp, k * 1.4, this.modeCamTarget);
    Vector3.LerpToRef(this.modeCamPos, desiredPos, k, this.modeCamPos);
    this.camera.setTarget(this.modeCamTarget);
    this.camera.setPosition(this.modeCamPos);

    // 轨迹记录（保留最近 720 个点）
    this.followTrail.push(wp.clone());
    if (this.followTrail.length > 720) this.followTrail.shift();
    this.rebuildTrail();
  }

  private rebuildTrail(): void {
    this.disposeTrail();
    if (this.followTrail.length < 2) return;
    // followTrail 本身是有序折线，CreateLines 按连续点连接
    const mesh = MeshBuilder.CreateLines('follow-trail', { points: this.followTrail }, this.scene);
    mesh.color = Color3.FromHexString('#fde68a');
    mesh.alpha = 0.9;
    mesh.isPickable = false;
    this.trailMesh = mesh;
  }

  private disposeTrail(): void {
    if (this.trailMesh) {
      this.trailMesh.dispose();
      this.trailMesh = null;
    }
  }

  /** 结束跟随后保留轨迹线作为搬运路径展示 */
  freezeTrail(): void {
    this.followSlot = -1;
    this.followMarker.setEnabled(false);
    this.followLabel = '';
  }

  // ------------------------------------------------------------- 帧上传 / 渲染

  private pixelScale(): number {
    return this.engine.getRenderHeight() / (2 * Math.tan(this.camera.fov / 2));
  }

  private uploadParticles(): void {
    const p = this.sim.particles;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      if (p.active[i] === 1) {
        const li = p.layer[i];
        const id = INDEX_LAYER[li];
        const x = p.px[i];
        const z = p.pz[i];
        this.gpuPos[i3] = x;
        this.gpuPos[i3 + 1] = this.particleY(id, x, z);
        this.gpuPos[i3 + 2] = z;
        const c = LAYER_COLORS[id];
        const visible = this.layerVisible[id] ? 1 : 0;
        this.gpuCol[i4] = c[0];
        this.gpuCol[i4 + 1] = c[1];
        this.gpuCol[i4 + 2] = c[2];
        this.gpuCol[i4 + 3] = visible;
        this.gpuSize[i] =
          LAYER_POINT_SIZE[id] * (0.82 + 0.36 * p.seed[i]) * (0.9 + 0.2 * p.age[i] / 520);
      } else {
        this.gpuCol[i4 + 3] = 0;
        this.gpuSize[i] = 0;
      }
    }
    this.particleMesh.updateVerticesData(VertexBuffer.PositionKind, this.gpuPos);
    this.particleMesh.updateVerticesData(VertexBuffer.ColorKind, this.gpuCol);
    this.particleMesh.updateVerticesData('size', this.gpuSize);
    this.particleMat.setFloat('uPixelScale', this.pixelScale());
  }

  render(): void {
    this.uploadParticles();
    this.scene.render();
  }

  captureDataUrl(): string {
    return this.canvas.toDataURL('image/png');
  }

  get canvasElement(): HTMLCanvasElement {
    return this.canvas;
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
    this.scene.dispose();
    this.engine.dispose();
  }
}

const LAYER_COLORS_HEX: Record<LayerId, string> = {
  surface: '#38bdf8',
  mid: '#f59e0b',
  bottom: '#e8eef7',
};
