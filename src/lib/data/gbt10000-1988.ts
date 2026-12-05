import type { GBT10000Row, Percentile, Sex } from '../types/anthropometry';
import { mm } from '../units/mm';

/**
 * GB/T 10000-1988《中国成年人人体尺寸》总组（18–60 岁）数据，单位 mm。
 * 来源：国家标准公开数据（openstd.samr.gov.cn，标准号 GB/T 10000-1988）。
 * 仅收录本应用矢状面关节链建模所需、且已核实的立姿/坐姿与肢段项目。
 * 横向尺寸（肩宽/胸厚）与足长国标页未直接收录，改由 segment-ratios 按身高比例回退。
 */
const RAW: Array<
  [Sex, Percentile, number, number, number, number, number, number, number, number, number]
> = [
  // sex, p, stature, shoulderH, elbowH, kneeH(sit), hipH, upperarm, forearm, thigh, leg
  ['male', 1, 1543, 1244, 925, 441, 701, 279, 206, 413, 324],
  ['male', 5, 1583, 1281, 954, 456, 728, 289, 216, 428, 338],
  ['male', 50, 1678, 1367, 1024, 493, 790, 313, 237, 465, 369],
  ['male', 95, 1775, 1455, 1096, 532, 856, 338, 258, 505, 403],
  ['male', 99, 1814, 1494, 1128, 549, 887, 349, 268, 523, 419],
  ['female', 1, 1449, 1166, 873, 410, 648, 252, 185, 387, 300],
  ['female', 5, 1484, 1195, 899, 424, 673, 262, 195, 402, 313],
  ['female', 50, 1570, 1271, 960, 458, 732, 284, 213, 438, 344],
  ['female', 95, 1659, 1350, 1023, 493, 792, 308, 234, 476, 376],
  ['female', 99, 1697, 1385, 1050, 507, 819, 319, 242, 494, 390],
];

export const GBT10000_1988: GBT10000Row[] = RAW.map(
  ([sex, percentile, stature, shoulderHeight, elbowHeight, kneeHeight, hipHeight,
    upperarmLength, forearmLength, thighLength, legLength]) => ({
    sex,
    percentile,
    stature: mm(stature),
    shoulderHeight: mm(shoulderHeight),
    elbowHeight: mm(elbowHeight),
    kneeHeight: mm(kneeHeight),
    hipHeight: mm(hipHeight),
    upperarmLength: mm(upperarmLength),
    forearmLength: mm(forearmLength),
    thighLength: mm(thighLength),
    legLength: mm(legLength),
  }),
);

/** 按性别取该性别全部百分位行（按 stature 升序） */
export function rowsBySex(sex: Sex): GBT10000Row[] {
  return GBT10000_1988.filter((r) => r.sex === sex).sort((a, b) => a.stature - b.stature);
}
