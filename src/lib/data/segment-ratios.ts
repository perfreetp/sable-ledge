import type { SegmentRatios } from '../types/anthropometry';

/**
 * 身高→肢段比例回退系数。
 * 依据 GB/T 10000-1988 男 P50 反算的典型比例（肢段/身高），用于国标表未覆盖的
 * 任意身高插值缺项，以及国标页未直接收录的横向/末端尺寸。属工程近似，非标准强制值。
 *
 * 参考（男 P50，身高 1678）：上臂 313、前臂 237、大腿 465、小腿 369、
 * 肩高 1367、会阴高 790。
 */
export const SEGMENT_RATIOS: SegmentRatios = {
  upperarm: 313 / 1678,
  forearm: 237 / 1678,
  thigh: 465 / 1678,
  shank: 369 / 1678,
  // 肩到髋的躯干矢状长度近似 = 肩高 - 会阴高
  shoulderToHip: (1367 - 790) / 1678,
  // 以下为国标页未收录项的常见成年人比例近似
  foot: 245 / 1678,
  shoulderBreadth: 430 / 1678,
  chestDepth: 210 / 1678,
};
