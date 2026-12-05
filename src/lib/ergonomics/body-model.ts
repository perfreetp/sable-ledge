import type {
  AnthropometrySettings,
  BodyModel,
  GBT10000Row,
  Sex,
} from '../types/anthropometry';
import type { Mm } from '../units/mm';
import { mm } from '../units/mm';
import { clamp, lerp } from '../geometry/vec';
import { rowsBySex } from '../data/gbt10000-1988';
import { SEGMENT_RATIOS } from '../data/segment-ratios';

/** 在某性别的百分位行间按身高线性插值（超出表范围则夹取到端点） */
function interpolateRows(rows: GBT10000Row[], stature: Mm): GBT10000Row {
  const s = stature as number;
  if (s <= rows[0].stature) return rows[0];
  if (s >= rows[rows.length - 1].stature) return rows[rows.length - 1];
  for (let i = 0; i < rows.length - 1; i++) {
    const lo = rows[i];
    const hi = rows[i + 1];
    if (s >= lo.stature && s <= hi.stature) {
      const t = (s - lo.stature) / (hi.stature - lo.stature);
      const mix = (a: number, b: number) => mm(lerp(a, b, t));
      return {
        sex: lo.sex,
        percentile: lo.percentile,
        stature: mm(s),
        shoulderHeight: mix(lo.shoulderHeight, hi.shoulderHeight),
        elbowHeight: mix(lo.elbowHeight, hi.elbowHeight),
        kneeHeight: mix(lo.kneeHeight, hi.kneeHeight),
        hipHeight: mix(lo.hipHeight, hi.hipHeight),
        upperarmLength: mix(lo.upperarmLength, hi.upperarmLength),
        forearmLength: mix(lo.forearmLength, hi.forearmLength),
        thighLength: mix(lo.thighLength, hi.thighLength),
        legLength: mix(lo.legLength, hi.legLength),
      };
    }
  }
  return rows[rows.length - 1];
}

/** 由身高生成单个人体模型。实测项用国标插值，横向/末端尺寸用比例回退 */
export function buildBodyModel(stature: Mm, sex: Sex = 'male'): BodyModel {
  const rows = rowsBySex(sex);
  const r = interpolateRows(rows, clamp(stature as number, rows[0].stature, rows[rows.length - 1].stature) as Mm);
  const s = stature as number;
  return {
    stature: mm(s),
    sex,
    upperarm: r.upperarmLength,
    forearm: r.forearmLength,
    thigh: r.thighLength,
    shank: r.legLength,
    shoulderHeight: r.shoulderHeight,
    hipHeight: r.hipHeight,
    footLength: mm(SEGMENT_RATIOS.foot * s),
    shoulderBreadth: mm(SEGMENT_RATIOS.shoulderBreadth * s),
    chestDepth: mm(SEGMENT_RATIOS.chestDepth * s),
  };
}

/** 按设置生成一组覆盖目标身高范围的人体模型（含两端点） */
export function buildBodyModels(settings: AnthropometrySettings): BodyModel[] {
  const { from, to } = settings.heightRange;
  const step = Math.max(settings.heightSteps as number, 1);
  const sex: Sex = settings.sex === 'mixed' ? 'male' : settings.sex;
  const out: BodyModel[] = [];
  for (let h = from as number; h < to; h += step) {
    out.push(buildBodyModel(mm(h), sex));
  }
  // 保证末端 to 一定包含
  out.push(buildBodyModel(to, sex));
  return out;
}
