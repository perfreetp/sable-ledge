<script lang="ts">
  interface Props {
    value: number;
    unit?: string;
    oninput: (v: number) => void;
    min?: number;
    step?: number;
  }
  let { value, unit = 'mm', oninput, min, step = 1 }: Props = $props();
</script>

<div class="num">
  <input
    type="number"
    {value}
    {min}
    {step}
    oninput={(e) => oninput(Number((e.currentTarget as HTMLInputElement).value))}
  />
  <span class="unit">{unit}</span>
</div>

<style>
  .num {
    position: relative;
  }
  .unit {
    position: absolute;
    right: 10px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    font-size: 11px;
    pointer-events: none;
  }
  input {
    padding-right: 38px;
  }
</style>
