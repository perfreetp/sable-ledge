<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import NumberField from '../common/NumberField.svelte';

  const eq = $derived(docState.equipment);
</script>

<div class="tab-body">
  <div class="section-title">厂商与型号</div>
  <div class="field">
    <label>厂商</label>
    <input value={eq.manufacturer ?? ''} oninput={(e) => (eq.manufacturer = e.currentTarget.value)} />
  </div>
  <div class="field">
    <label>型号</label>
    <input value={eq.model ?? ''} oninput={(e) => (eq.model = e.currentTarget.value)} />
  </div>

  <div class="section-title">框架管材</div>
  <div class="row2">
    <div class="field">
      <label>外径/边长</label>
      <NumberField value={eq.tube.outer} oninput={(v) => (eq.tube.outer = v)} />
    </div>
    <div class="field">
      <label>壁厚</label>
      <NumberField value={eq.tube.wall} oninput={(v) => (eq.tube.wall = v)} />
    </div>
  </div>
  <div class="field">
    <label>截面</label>
    <select value={eq.tube.section} oninput={(e) => (eq.tube.section = e.currentTarget.value as 'square' | 'round')}>
      <option value="square">方管</option>
      <option value="round">圆管</option>
    </select>
  </div>

  <div class="section-title">立柱孔位</div>
  <div class="row2">
    <div class="field">
      <label>孔间距</label>
      <NumberField value={eq.holes.spacing} oninput={(v) => (eq.holes.spacing = v)} />
    </div>
    <div class="field">
      <label>孔径</label>
      <NumberField value={eq.holes.diameter} oninput={(v) => (eq.holes.diameter = v)} />
    </div>
  </div>
  <div class="row2">
    <div class="field">
      <label>首孔高度</label>
      <NumberField value={eq.holes.firstHoleHeight} oninput={(v) => (eq.holes.firstHoleHeight = v)} />
    </div>
    <div class="field">
      <label>立柱高度</label>
      <NumberField value={eq.holes.columnHeight} oninput={(v) => (eq.holes.columnHeight = v)} />
    </div>
  </div>

  <div class="section-title">占地尺寸</div>
  <div class="row2">
    <div class="field">
      <label>宽</label>
      <NumberField value={eq.footprint.width} oninput={(v) => (eq.footprint.width = v)} />
    </div>
    <div class="field">
      <label>深</label>
      <NumberField value={eq.footprint.depth} oninput={(v) => (eq.footprint.depth = v)} />
    </div>
  </div>
  <p class="muted">所有几何按真实毫米比例绘制；管径、孔距等硬尺寸恒以 mm 标注。</p>
</div>
