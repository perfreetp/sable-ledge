/** 原生 Web Components 操作面板。组件通过 CustomEvent 与主控通信,主控回填 setXxx 方法。 */

const CSS = `
  :host { font: 12px/1.6 "Segoe UI","Microsoft YaHei",system-ui,sans-serif; color:#cfd8e3; }
  h2 { font-size:12px; letter-spacing:.1em; color:#7fd4ff; margin:0 0 8px; font-weight:600; }
  h2 .en { color:#5b6b7c; font-weight:400; margin-left:6px; font-size:10px; }
  button { background:#1f6feb; border:0; color:#fff; border-radius:4px; padding:4px 10px;
           cursor:pointer; font-size:12px; margin:2px 4px 2px 0; }
  button.sec { background:#2d333b; }
  button.warn { background:#9e4a3a; }
  button:disabled { opacity:.4; cursor:default; }
  input[type=range] { width:100%; accent-color:#1f6feb; }
  input[type=number] { width:56px; background:#0d1117; border:1px solid #2d333b; color:#cfd8e3;
                       border-radius:4px; padding:2px 4px; }
  .row { margin:6px 0; }
  .lbl { display:flex; justify-content:space-between; color:#9fb0c0; font-size:11px; }
  .lbl b { color:#e6edf3; font-weight:600; }
  .stat { color:#9fb0c0; font-size:11px; white-space:pre-line; }
  .stat b { color:#7ee2a8; }
  .stat .bad { color:#ff7b72; }
  table { width:100%; border-collapse:collapse; font-size:11px; margin-top:4px; }
  td,th { border-bottom:1px solid #262d36; padding:2px 4px; text-align:left; }
  th { color:#7fd4ff; font-weight:600; }
  .hint { color:#6b7a89; font-size:10px; margin-top:4px; }
  label.ck { display:flex; gap:6px; align-items:center; margin:4px 0; cursor:pointer; }
`;

function emit(el: HTMLElement, name: string, detail?: unknown): void {
  el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

function sliderRow(label: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string): string {
  return `<div class="row" data-slider>
    <div class="lbl"><span>${label}</span><b data-val>${fmt(value)}</b></div>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`;
}

abstract class BasePanel extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>${this.template()}`;
    this.ready(root as ShadowRoot);
  }
  abstract template(): string;
  ready(_root: ShadowRoot): void {}
  $(sel: string): HTMLElement {
    const el = this.shadowRoot!.querySelector(sel);
    if (!el) throw new Error('missing ' + sel);
    return el as HTMLElement;
  }
  bindSlider(sel: string, fmt: (v: number) => string, cb: (v: number) => void): void {
    const row = this.$(sel);
    const input = row.querySelector('input') as HTMLInputElement;
    const val = row.querySelector('[data-val]')!;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      val.textContent = fmt(v);
      cb(v);
    });
  }
}

/* ---------------- 1. 调查区边界 ---------------- */
export class BoundaryPanel extends BasePanel {
  template(): string {
    return `<h2>① 调查区边界<span class="en">Survey Boundary</span></h2>
      <div class="row">
        <button id="b-start">开始圈定</button>
        <button id="b-undo" class="sec">撤销顶点</button>
        <button id="b-close" class="sec">闭合边界</button>
      </div>
      <div class="row">
        <button id="b-sample" class="sec">载入示例边界</button>
        <button id="b-clear" class="warn">清除</button>
      </div>
      <div class="stat" id="info">尚未圈定边界。点击"开始圈定"后在视图中逐点单击。</div>
      <div class="hint">绘制模式下相机旋转已锁定;闭合后可继续下一步。</div>`;
  }
  ready(): void {
    this.$('#b-start').addEventListener('click', () => emit(this, 'boundary-start'));
    this.$('#b-undo').addEventListener('click', () => emit(this, 'boundary-undo'));
    this.$('#b-close').addEventListener('click', () => emit(this, 'boundary-close'));
    this.$('#b-sample').addEventListener('click', () => emit(this, 'boundary-sample'));
    this.$('#b-clear').addEventListener('click', () => emit(this, 'boundary-clear'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

/* ---------------- 2. 数据导入 ---------------- */
export class DataPanel extends BasePanel {
  template(): string {
    return `<h2>② 水深数据导入<span class="en">MBES / Isobath</span></h2>
      <div class="row">
        <button id="d-bath">导入水深点 CSV</button>
        <button id="d-iso" class="sec">导入等深线 JSON</button>
      </div>
      <div class="row">
        <button id="d-sub" class="sec">导入浅地层 CSV</button>
        <button id="d-sample" class="sec">载入示例数据</button>
      </div>
      <input type="file" id="f-bath" accept=".csv,.txt" hidden>
      <input type="file" id="f-iso" accept=".json" hidden>
      <input type="file" id="f-sub" accept=".csv,.txt" hidden>
      <div class="stat" id="info">未导入数据。</div>
      <div class="hint">水深点 CSV: x,z,depth,lineId(可含表头)<br>
        等深线 JSON: [{"depth":20,"pts":[[x,z],…]},…]<br>
        浅地层 CSV: x,z,thickness(界面厚度,m)</div>`;
  }
  ready(): void {
    const pick = (btn: string, input: string, ev: string) => {
      const fi = this.$(input) as HTMLInputElement;
      this.$(btn).addEventListener('click', () => fi.click());
      fi.addEventListener('change', () => {
        if (fi.files && fi.files[0]) emit(this, ev, fi.files[0]);
        fi.value = '';
      });
    };
    pick('#d-bath', '#f-bath', 'data-bath-file');
    pick('#d-iso', '#f-iso', 'data-iso-file');
    pick('#d-sub', '#f-sub', 'data-sub-file');
    this.$('#d-sample').addEventListener('click', () => emit(this, 'data-sample'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

/* ---------------- 3. 网格与光滑 ---------------- */
export class MeshPanel extends BasePanel {
  template(): string {
    return `<h2>③ 自适应网格与光滑<span class="en">Adaptive Mesh</span></h2>
      ${sliderRow('网格密度(最小单元 m)', 4, 40, 1, 12, v => v.toFixed(0) + ' m')}
      ${sliderRow('光滑程度', 0, 1, 0.01, 0.2, v => (v * 100).toFixed(0) + ' %')}
      ${sliderRow('偏差报警阈值 (m)', 0.1, 2, 0.05, 0.5, v => v.toFixed(2) + ' m')}
      ${sliderRow('垂向夸张(仅显示)', 1, 5, 0.1, 1, v => v.toFixed(1) + ' ×')}
      <div class="row"><button id="m-build">生成 / 重建地形</button></div>
      <div class="stat" id="info">网格密度按等深线疏密与坡度自适应:陡坡、沟槽加密,平缓区放稀。</div>`;
  }
  ready(): void {
    const rows = this.shadowRoot!.querySelectorAll('[data-slider]');
    const keys = ['minCell', 'smooth', 'devThreshold', 'vertExagg'];
    rows.forEach((row, i) => {
      const input = row.querySelector('input') as HTMLInputElement;
      const val = row.querySelector('[data-val]')!;
      const fmts = [
        (v: number) => v.toFixed(0) + ' m',
        (v: number) => (v * 100).toFixed(0) + ' %',
        (v: number) => v.toFixed(2) + ' m',
        (v: number) => v.toFixed(1) + ' ×',
      ];
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        val.textContent = fmts[i](v);
        emit(this, 'param-change', { key: keys[i], value: v });
      });
    });
    this.$('#m-build').addEventListener('click', () => emit(this, 'mesh-rebuild'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

/* ---------------- 4. 测线冲突 ---------------- */
export class ConflictPanel extends BasePanel {
  template(): string {
    return `<h2>④ 测线交叉冲突<span class="en">Crossline Conflict</span></h2>
      <div class="row"><button id="c-detect">检测交叉冲突</button>
        <button id="c-apply" class="warn" disabled>按优先级取舍并重新内插</button></div>
      <div class="stat" id="info">测线交叉处水深点打架时,按测线优先级取舍(数值小者优先)。</div>
      <div id="lines"></div>`;
  }
  ready(): void {
    this.$('#c-detect').addEventListener('click', () => emit(this, 'conflict-detect'));
    this.$('#c-apply').addEventListener('click', () => emit(this, 'conflict-apply'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
  setApplyEnabled(v: boolean): void { (this.$('#c-apply') as HTMLButtonElement).disabled = !v; }
  /** 测线优先级编辑表 */
  setLines(lines: { id: string; rank: number }[]): void {
    const box = this.$('#lines');
    if (lines.length === 0) { box.innerHTML = ''; return; }
    box.innerHTML = `<table><tr><th>测线</th><th>优先级</th></tr>${
      lines.map(l => `<tr><td>${l.id}</td>
        <td><input type="number" min="1" max="9" value="${l.rank}" data-line="${l.id}"></td></tr>`).join('')
    }</table>`;
    box.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('change', () => {
        emit(this, 'priority-change', {
          lineId: (inp as HTMLInputElement).dataset.line,
          rank: parseInt((inp as HTMLInputElement).value, 10) || 99,
        });
      });
    });
  }
}

/* ---------------- 5. 区域裁切 ---------------- */
export class ClipPanel extends BasePanel {
  template(): string {
    return `<h2>⑤ 区域框选裁切<span class="en">Clip &amp; Seal</span></h2>
      <div class="row">
        <button id="k-start">开始框选</button>
        <button id="k-clear" class="warn">清除裁切</button>
      </div>
      <div class="stat" id="info">未裁切。框选后裁掉框外部分,裁切边自动向下封口,不露空。</div>
      <div class="hint">点击"开始框选"后在视图中单击两个对角点。</div>`;
  }
  ready(): void {
    this.$('#k-start').addEventListener('click', () => emit(this, 'clip-start'));
    this.$('#k-clear').addEventListener('click', () => emit(this, 'clip-clear'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

/* ---------------- 6. 沉积层 ---------------- */
export class SedimentPanel extends BasePanel {
  template(): string {
    return `<h2>⑥ 沉积层界面<span class="en">Sub-bottom Layer</span></h2>
      ${sliderRow('层间显示厚度比例', 0, 2, 0.05, 1, v => (v * 100).toFixed(0) + ' %')}
      <label class="ck"><input type="checkbox" id="s-vis" checked> 显示沉积层界面</label>
      <label class="ck"><input type="checkbox" id="s-alpha"> 地形半透明(便于观察层位)</label>
      <div class="stat" id="info">按浅地层剖面解释的界面厚度,叠到地形面之下。</div>`;
  }
  ready(): void {
    const row = this.shadowRoot!.querySelector('[data-slider]')!;
    const input = row.querySelector('input') as HTMLInputElement;
    const val = row.querySelector('[data-val]')!;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      val.textContent = (v * 100).toFixed(0) + ' %';
      emit(this, 'param-change', { key: 'sedimentScale', value: v });
    });
    this.$('#s-vis').addEventListener('change', e =>
      emit(this, 'sediment-visible', (e.target as HTMLInputElement).checked));
    this.$('#s-alpha').addEventListener('change', e =>
      emit(this, 'terrain-alpha', (e.target as HTMLInputElement).checked ? 0.55 : 1));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

/* ---------------- 7. 交付导出 ---------------- */
export class ExportPanel extends BasePanel {
  template(): string {
    return `<h2>⑦ 交付导出<span class="en">Deliver</span></h2>
      <div class="row">
        <button id="e-obj">导出地形 OBJ</button>
        <button id="e-glb" class="sec">导出 GLB</button>
        <button id="e-json" class="sec">导出参数 JSON</button>
      </div>
      <div class="stat" id="info">网格密度与光滑参数定稿后,连同地形面一并交付勘察单位做路由与基础设计。</div>`;
  }
  ready(): void {
    this.$('#e-obj').addEventListener('click', () => emit(this, 'export-obj'));
    this.$('#e-glb').addEventListener('click', () => emit(this, 'export-glb'));
    this.$('#e-json').addEventListener('click', () => emit(this, 'export-json'));
  }
  setInfo(html: string): void { this.$('#info').innerHTML = html; }
}

customElements.define('boundary-panel', BoundaryPanel);
customElements.define('data-panel', DataPanel);
customElements.define('mesh-panel', MeshPanel);
customElements.define('conflict-panel', ConflictPanel);
customElements.define('clip-panel', ClipPanel);
customElements.define('sediment-panel', SedimentPanel);
customElements.define('export-panel', ExportPanel);
