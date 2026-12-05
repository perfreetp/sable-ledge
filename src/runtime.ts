import type { CityData } from './data/types';

/** 运行时句柄：供冒烟测试与调试访问已生成数据（应用内部不依赖它） */
export const runtime: { data: CityData | null; genMs: number } = {
  data: null,
  genMs: 0,
};
