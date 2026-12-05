import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight,
  LinesMesh, Mesh, MeshBuilder, PointerEventTypes, PointsCloudSystem, Scene,
  StandardMaterial, Vector3, VertexData,
} from '@babylonjs/core';
import type { P2, Isobath } from '../types';

export type SceneMode = 'navigate' | 'draw-boundary' | 'draw-clip';

export class TerrainScene {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  onGroundClick: ((x: number, z: number) => void) | null = null;

  private terrain: Mesh | null = null;
  private sediment: Mesh | null = null;
  private pcs: PointsCloudSystem | null = null;
  private boundaryLines: LinesMesh | null = null;
  private boundaryMarkers: Mesh[] = [];
  private isobathLines: LinesMesh[] = [];
  private clipLines: LinesMesh | null = null;
  private refGrid: Mesh;
  private mode: SceneMode = 'navigate';

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.05, 0.07, 0.1, 1);

    this.camera = new ArcRotateCamera('cam', -Math.PI / 2, 0.85, 1800, new Vector3(0, 0, 0), this.scene);
    this.camera.attachControl(canvas, true);
    this.camera.wheelPrecision = 3;
    this.camera.lowerRadiusLimit = 100;
    this.camera.upperRadiusLimit = 6000;
    this.camera.maxZ = 20000;

    const hemi = new HemisphericLight('hemi', new Vector3(0.3, 1, 0.2), this.scene);
    hemi.intensity = 0.75;
    const dir = new DirectionalLight('dir', new Vector3(-0.4, -1, 0.3), this.scene);
    dir.intensity = 0.7;

    // 参考格网(绘制时的拾取面)
    this.refGrid = MeshBuilder.CreateGround('ref', { width: 4000, height: 4000, subdivisions: 40 }, this.scene);
    const gm = new StandardMaterial('gmat', this.scene);
    gm.wireframe = true;
    gm.alpha = 0.12;
    gm.emissiveColor = new Color3(0.4, 0.5, 0.6);
    gm.disableLighting = true;
    this.refGrid.material = gm;

    this.scene.onPointerObservable.add(pi => {
      if (pi.type !== PointerEventTypes.POINTERDOWN || this.mode === 'navigate') return;
      const ray = this.scene.createPickingRay(
        this.scene.pointerX, this.scene.pointerY, null, this.camera);
      const t = -ray.origin.y / ray.direction.y;
      if (!isFinite(t) || t < 0) return;
      const p = ray.origin.add(ray.direction.scale(t));
      this.onGroundClick?.(p.x, p.z);
    });

    window.addEventListener('resize', () => this.engine.resize());
    this.engine.runRenderLoop(() => this.scene.render());
  }

  setMode(m: SceneMode): void {
    this.mode = m;
    // 绘制模式下暂停相机旋转,避免拖动冲突
    if (m === 'navigate') this.camera.attachControl(this.engine.getRenderingCanvas()!, true);
    else this.camera.detachControl();
  }

  focusOn(cx: number, cz: number, radius: number): void {
    this.camera.setTarget(new Vector3(cx, 0, cz));
    this.camera.radius = radius;
  }

  // ---------- 地形 ----------
  setTerrain(positions: Float32Array, indices: Uint32Array, colors: Float32Array): void {
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    if (!this.terrain) {
      this.terrain = new Mesh('terrain', this.scene);
      const mat = new StandardMaterial('tmat', this.scene);
      mat.specularColor = new Color3(0.05, 0.05, 0.05);
      mat.backFaceCulling = false;
      this.terrain.material = mat;
    }
    const vd = new VertexData();
    vd.positions = Array.from(positions);
    vd.indices = Array.from(indices);
    vd.normals = normals;
    vd.colors = Array.from(colors);
    vd.applyToMesh(this.terrain, true);
  }

  setTerrainAlpha(a: number): void {
    const mat = this.terrain?.material as StandardMaterial | null;
    if (mat) { mat.alpha = a; if (this.terrain) this.terrain.visibility = a; }
  }

  clearTerrain(): void {
    this.terrain?.dispose(); this.terrain = null;
    this.sediment?.dispose(); this.sediment = null;
  }

  // ---------- 沉积层界面 ----------
  setSediment(positions: Float32Array, indices: Uint32Array): void {
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    if (!this.sediment) {
      this.sediment = new Mesh('sediment', this.scene);
      const mat = new StandardMaterial('smat', this.scene);
      mat.emissiveColor = new Color3(0.55, 0.35, 0.12);
      mat.alpha = 0.85;
      mat.backFaceCulling = false;
      this.sediment.material = mat;
    }
    const vd = new VertexData();
    vd.positions = Array.from(positions);
    vd.indices = Array.from(indices);
    vd.normals = normals;
    vd.applyToMesh(this.sediment, true);
    this.sediment.isVisible = true;
  }

  setSedimentVisible(v: boolean): void { if (this.sediment) this.sediment.isVisible = v; }
  clearSediment(): void { this.sediment?.dispose(); this.sediment = null; }

  // ---------- 水深点云(按偏差着色) ----------
  setBathPoints(pts: { x: number; y: number; z: number; r: number; g: number; b: number }[]): void {
    if (this.pcs) { this.pcs.mesh?.dispose(); this.pcs = null; }
    if (pts.length === 0) return;
    this.pcs = new PointsCloudSystem('pcs', 2.5, this.scene);
    this.pcs.addPoints(pts.length, (p: { position: Vector3; color: Color4 }, i: number) => {
      const s = pts[i]!;
      p.position = new Vector3(s.x, s.y, s.z);
      p.color = new Color4(s.r, s.g, s.b, 1);
    });
    this.pcs.buildMeshAsync();
  }

  // ---------- 边界 ----------
  setBoundary(poly: P2[], closed: boolean): void {
    this.boundaryLines?.dispose();
    this.boundaryLines = null;
    if (poly.length < 2) return;
    const pts = poly.map(p => new Vector3(p.x, 2, p.z));
    if (closed && poly.length > 2) pts.push(new Vector3(poly[0].x, 2, poly[0].z));
    this.boundaryLines = MeshBuilder.CreateLines('bnd', {
      points: pts, updatable: false,
    }, this.scene);
    this.boundaryLines.color = new Color3(0.5, 0.85, 1);
  }

  setBoundaryMarkers(poly: P2[]): void {
    for (const m of this.boundaryMarkers) m.dispose();
    this.boundaryMarkers = poly.map(p => {
      const s = MeshBuilder.CreateSphere('bm', { diameter: 8 }, this.scene);
      s.position = new Vector3(p.x, 2, p.z);
      const mat = new StandardMaterial('bmm', this.scene);
      mat.emissiveColor = new Color3(0.4, 0.8, 1);
      mat.disableLighting = true;
      s.material = mat;
      return s;
    });
  }

  // ---------- 等深线 ----------
  setIsobaths(isobaths: Isobath[]): void {
    for (const m of this.isobathLines) m.dispose();
    this.isobathLines = [];
    for (const iso of isobaths) {
      if (iso.pts.length < 2) continue;
      const y = -iso.depth + 1.5;
      const line = MeshBuilder.CreateLines('iso', {
        points: iso.pts.map(p => new Vector3(p.x, y, p.z)),
      }, this.scene);
      line.color = new Color3(0.95, 0.75, 0.3);
      line.alpha = 0.7;
      this.isobathLines.push(line);
    }
  }

  // ---------- 裁切框 ----------
  setClipPreview(rect: { x0: number; z0: number; x1: number; z1: number } | null): void {
    this.clipLines?.dispose();
    this.clipLines = null;
    if (!rect) return;
    const pts = [
      new Vector3(rect.x0, 3, rect.z0), new Vector3(rect.x1, 3, rect.z0),
      new Vector3(rect.x1, 3, rect.z1), new Vector3(rect.x0, 3, rect.z1),
      new Vector3(rect.x0, 3, rect.z0),
    ];
    this.clipLines = MeshBuilder.CreateLines('clip', { points: pts }, this.scene);
    this.clipLines.color = new Color3(1, 0.5, 0.6);
  }

  get terrainMesh(): Mesh | null { return this.terrain; }
  get sedimentMesh(): Mesh | null { return this.sediment; }
}
