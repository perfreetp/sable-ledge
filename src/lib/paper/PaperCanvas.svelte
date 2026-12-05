<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { ViewModel } from '../types/view-model';
  import { ViewEngine } from './view-engine';
  import { renderViewModel } from './renderers/view.renderer';

  interface Props {
    model: ViewModel;
    fitKey?: unknown;
    engineRef?: (engine: ViewEngine | null) => void;
  }

  let { model, fitKey = 0, engineRef }: Props = $props();
  let canvasEl: HTMLCanvasElement;
  let engine: ViewEngine | null = null;

  onMount(() => {
    engine = new ViewEngine(canvasEl);
    engineRef?.(engine);
    if (model.geometry.contentBounds) {
      const b = model.geometry.contentBounds;
      engine.fitBounds({ minX: b.min.x, minY: b.min.y, maxX: b.max.x, maxY: b.max.y });
    }
    redraw();
  });

  const redraw = () => {
    if (!engine) return;
    renderViewModel({ engine }, model);
    engine.scope.view!.update();
  };

  // 模型变化 → 重绘
  $effect(() => {
    void model;
    redraw();
  });

  // fitKey 变化 → 重新适应
  $effect(() => {
    void fitKey;
    if (engine && model.geometry.contentBounds) {
      const b = model.geometry.contentBounds;
      engine.fitBounds({ minX: b.min.x, minY: b.min.y, maxX: b.max.x, maxY: b.max.y });
    }
  });

  onDestroy(() => {
    engineRef?.(null);
    engine?.destroy();
    engine = null;
  });
</script>

<div class="canvas-host">
  <canvas bind:this={canvasEl}></canvas>
</div>

<style>
  .canvas-host {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #fff;
  }
  canvas {
    display: block;
  }
</style>
