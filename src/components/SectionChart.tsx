// 断面图（SVG 矢量）：地形线 + 设计/常水位 + 各品种适生水深色带 + 坡脚 + 平面斑块实铺覆盖
import { createMemo } from 'solid-js';
import { For } from 'solid-js';
import type { CrossSection } from '../types';
import { state } from '../state';
import { accountSection, findSlopeToes, terrainZ } from '../geo/engine';
import { channelAvoidHalf } from '../geo/river';

const W = 980;
const H = 560;
const ML = 64;
const MR = 58;
const MT = 26;
const MB = 54;
const U_MIN = -46;
const U_MAX = 46;
const Z_MIN = -0.6;
const Z_MAX = 4.8;

const xOf = (u: number) => ML + ((u - U_MIN) / (U_MAX - U_MIN)) * (W - ML - MR);
const yOf = (z: number) => H - MB - ((z - Z_MIN) / (Z_MAX - Z_MIN)) * (H - MT - MB);

function terrainPath(sec: CrossSection): string {
  return sec.terrain.map((nd, i) => `${i === 0 ? 'M' : 'L'}${xOf(nd.u).toFixed(1)},${yOf(nd.z).toFixed(1)}`).join(' ');
}

function terrainSamplePath(sec: CrossSection, u0: number, u1: number, step = 0.25): string {
  const a = Math.min(u0, u1);
  const b = Math.max(u0, u1);
  const n = Math.max(2, Math.round((b - a) / step));
  let d = '';
  for (let i = 0; i <= n; i++) {
    const u = a + ((b - a) * i) / n;
    d += `${i === 0 ? 'M' : 'L'}${xOf(u).toFixed(1)},${yOf(terrainZ(sec, u)).toFixed(1)} `;
  }
  return d;
}

export default function SectionChart(props: { sec: CrossSection }) {
  const accounts = createMemo(() =>
    accountSection(props.sec, state.species, state.designLevel, state.patches),
  );
  const toes = createMemo(() => findSlopeToes(props.sec));
  const chLim = createMemo(() => channelAvoidHalf(props.sec.station));

  const gridZ = [0, 1, 2, 3, 4];
  const gridU = [-40, -30, -20, -10, 0, 10, 20, 30, 40];

  const waterPath = createMemo(() => {
    const hd = state.designLevel;
    let d = `M${xOf(U_MIN)},${yOf(hd)} L${xOf(U_MAX)},${yOf(hd)} `;
    const t = [...props.sec.terrain].sort((a, b) => b.u - a.u);
    d += t.map((nd) => `L${xOf(nd.u).toFixed(1)},${yOf(nd.z).toFixed(1)}`).join(' ');
    return d + ' Z';
  });

  const earthPath = createMemo(() => {
    const t = props.sec.terrain;
    let d = `M${xOf(t[0].u)},${yOf(t[0].z)} `;
    d += t.slice(1).map((nd) => `L${xOf(nd.u).toFixed(1)},${yOf(nd.z).toFixed(1)}`).join(' ');
    d += ` L${xOf(t[t.length - 1].u)},${yOf(Z_MIN)} L${xOf(t[0].u)},${yOf(Z_MIN)} Z`;
    return d;
  });

  return (
    <svg class="section-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${props.sec.name} 断面地形与适生带`}>
      <defs>
        <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#7dd3fc" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#0369a1" stop-opacity="0.28" />
        </linearGradient>
        <linearGradient id="earthGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d9c9a8" />
          <stop offset="100%" stop-color="#b9a37e" />
        </linearGradient>
      </defs>

      {/* 绘图区底色 */}
      <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="#fbfdfe" stroke="#e6edf4" />

      {/* 网格：高程 */}
      <For each={gridZ}>
        {(z) => (
          <g>
            <line x1={ML} x2={W - MR} y1={yOf(z)} y2={yOf(z)} stroke="#e8eef4" stroke-width={1} />
            <text x={ML - 8} y={yOf(z) + 4} text-anchor="end" font-size={11} fill="#74869a" font-family="var(--mono)">
              {z.toFixed(0)}
            </text>
          </g>
        )}
      </For>
      {/* 网格：横向偏移 */}
      <For each={gridU}>
        {(u) => (
          <g>
            <line x1={xOf(u)} x2={xOf(u)} y1={MT} y2={H - MB} stroke={u === 0 ? '#c9d6e2' : '#eef3f8'} stroke-width={u === 0 ? 1.4 : 1} />
            <text x={xOf(u)} y={H - MB + 18} text-anchor="middle" font-size={11} fill="#74869a" font-family="var(--mono)">
              {u > 0 ? `+${u}` : `${u}`}
            </text>
          </g>
        )}
      </For>

      {/* 水体与土体 */}
      <path d={waterPath()} fill="url(#waterGrad)" />
      <path d={earthPath()} fill="url(#earthGrad)" />
      <path d={terrainPath(props.sec)} fill="none" stroke="#7c6244" stroke-width={3} stroke-linejoin="round" stroke-linecap="round" />

      {/* 航道避让边界（断面处） */}
      <For each={[1, -1] as const}>
        {(side) => {
          const u = side * chLim();
          return (
            <g>
              <line x1={xOf(u)} x2={xOf(u)} y1={MT} y2={H - MB} stroke="#b45309" stroke-width={1.4} stroke-dasharray="7 5" opacity={0.75} />
              <text x={xOf(u) + (side === 1 ? 7 : -7)} y={H - MB - 9} text-anchor={side === 1 ? 'start' : 'end'} font-size={11} fill="#92400e" font-weight={800}
                style={{ paintOrder: 'stroke', stroke: '#fdf6e3', strokeWidth: 3.5 }}>
                航道避让线 {chLim().toFixed(1)}m
              </text>
            </g>
          );
        }}
      </For>

      {/* 常水位 / 设计水位 */}
      <line x1={ML} x2={W - MR} y1={yOf(state.normalLevel)} y2={yOf(state.normalLevel)} stroke="#6366f1" stroke-width={1.6} stroke-dasharray="9 5" />
      <text x={W - MR - 8} y={yOf(state.normalLevel) - 6} text-anchor="end" font-size={12} font-weight={700} fill="#4f46e5"
        style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3.5 }}>
        常水位 {state.normalLevel.toFixed(2)} m
      </text>
      <line x1={ML} x2={W - MR} y1={yOf(state.designLevel)} y2={yOf(state.designLevel)} stroke="#0369a1" stroke-width={2.2} />
      <text x={W - MR - 8} y={yOf(state.designLevel) - 7} text-anchor="end" font-size={12.5} font-weight={800} fill="#0369a1"
        style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3.5 }}>
        设计水位 {state.designLevel.toFixed(2)} m（适生水深基准）
      </text>

      {/* 品种适生色带 + 平面实铺亮芯 */}
      <For each={accounts()}>
        {(ac) => (
          <g>
            <For each={ac.runs}>
              {(r) => (
                <g>
                  <path d={terrainSamplePath(props.sec, r.u0, r.u1)} fill="none"
                    stroke={ac.species.color} stroke-width={12} stroke-linecap="round" opacity={0.42}>
                    <title>{`${ac.species.name} 适生带：水深 ${ac.species.depthMin}–${ac.species.depthMax}m，带宽 ${r.width.toFixed(2)}m`}</title>
                  </path>
                  {/* 窄带尺寸标注 */}
                  {r.width <= 2.6 && (
                    <text
                      x={xOf((r.u0 + r.u1) / 2)}
                      y={yOf(terrainZ(props.sec, (r.u0 + r.u1) / 2)) - 16}
                      text-anchor="middle"
                      font-size={12} font-weight={800} fill={ac.species.color}
                      style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4, strokeLinejoin: 'round' }}>
                      {`${ac.species.name} 适生宽 ${r.width.toFixed(2)}m`}
                    </text>
                  )}
                </g>
              )}
            </For>
            {/* 平面页斑块在本断面的实际覆盖：白色光晕 + 品种色亮芯 */}
            <For each={ac.coveredIntervals}>
              {(iv) => (
                <g>
                  <path d={terrainSamplePath(props.sec, iv[0], iv[1])} fill="none" stroke="#ffffff" stroke-width={8.5} stroke-linecap="round" opacity={0.95} />
                  <path d={terrainSamplePath(props.sec, iv[0], iv[1])} fill="none" stroke={ac.species.color} stroke-width={4.2} stroke-linecap="round" />
                </g>
              )}
            </For>
          </g>
        )}
      </For>

      {/* 坡脚标注 */}
      <For each={toes()}>
        {(toe) => (
          <g>
            <path
              d={`M${xOf(toe.u)},${yOf(toe.z) - 7} L${xOf(toe.u) - 6},${yOf(toe.z) + 4} L${xOf(toe.u) + 6},${yOf(toe.z) + 4} Z`}
              fill="#7c4a03" stroke="#fff" stroke-width={1.2} />
            <text
              x={xOf(toe.u) + (toe.side === -1 ? -12 : 12)}
              y={yOf(toe.z) + 20}
              text-anchor={toe.side === -1 ? 'end' : 'start'}
              font-size={11.5} font-weight={700} fill="#7c4a03"
              style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3.5 }}>
              {`坡脚 z=${toe.z.toFixed(2)}m（坡度 ${toe.slope.toFixed(2)}）`}
            </text>
          </g>
        )}
      </For>

      {/* 坐标轴标题 */}
      <text x={ML + (W - ML - MR) / 2} y={H - 12} text-anchor="middle" font-size={12.5} fill="#425466" font-weight={600}>
        断面横向偏移 u (m)　← 右岸（u−）　|　河心　|　左岸（u+）→
      </text>
      <text x={18} y={MT + (H - MT - MB) / 2} text-anchor="middle" font-size={12.5} fill="#425466" font-weight={600}
        transform={`rotate(-90 18 ${MT + (H - MT - MB) / 2})`}>
        高程 z (m，与水位同基准)
      </text>
    </svg>
  );
}
