<script lang="ts">
  import { LINE_STYLES } from '../../lib/geometry/line-styles';
  import type { LineStyleName } from '../../lib/geometry/line-styles';

  interface Props {
    style: LineStyleName;
    length?: number;
  }
  let { style, length = 40 }: Props = $props();
  const dash = $derived(LINE_STYLES[style]);
  const dashAttr = $derived(dash.length ? dash.join(' ') : undefined);
</script>

<svg width={length} height="10" class="swatch-svg">
  <line
    x1="2"
    y1="5"
    x2={length - 2}
    y2="5"
    stroke="#1f2937"
    stroke-width="2"
    stroke-dasharray={dashAttr}
  />
</svg>
