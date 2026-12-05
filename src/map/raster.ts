// 画布栅格图层：网格 1 单元 = 画布 1 像素，NEAREST 过滤保证缩放时单元边缘严格对齐

import * as PIXI from 'pixi.js';

export class GridRaster {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly image: ImageData;
  readonly texture: PIXI.Texture;
  readonly sprite: PIXI.Sprite;

  constructor(
    readonly cols: number,
    readonly rows: number,
    worldW: number,
    worldH: number,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = cols;
    this.canvas.height = rows;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.image = ctx.createImageData(cols, rows);

    this.texture = PIXI.Texture.from(this.canvas);
    this.texture.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
    this.texture.baseTexture.mipmap = false;

    this.sprite = new PIXI.Sprite(this.texture);
    // 画布像素数 = 网格数；把精灵拉伸到世界尺寸（每像素 = CELL 米）
    this.sprite.width = worldW;
    this.sprite.height = worldH;
    this.sprite.position.set(0, 0);
    this.sprite.renderable = true;
  }

  /** 写入第 k 个单元（k = j*cols+i）的 RGBA */
  setCell(k: number, r: number, g: number, b: number, a = 255): void {
    const d = this.image.data;
    const o = k * 4;
    d[o] = r;
    d[o + 1] = g;
    d[o + 2] = b;
    d[o + 3] = a;
  }

  clear(): void {
    this.image.data.fill(0);
  }

  /** 把 ImageData 上传到 GPU 纹理 */
  commit(): void {
    this.ctx.putImageData(this.image, 0, 0);
    this.texture.baseTexture.update();
  }

  setVisible(v: boolean): void {
    this.sprite.visible = v;
  }

  destroy(): void {
    this.texture.destroy(true);
    this.sprite.destroy();
  }
}
