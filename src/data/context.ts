import { createContext, useContext } from 'solid-js';
import type { CityData } from './types';

/** 已生成的城市数据通过 Context 注入各页面（数据就绪后才挂载路由） */
export const CityDataContext = createContext<CityData | null>(null);

export function useCityData(): CityData {
  const data = useContext(CityDataContext);
  if (!data) throw new Error('CityData 尚未就绪');
  return data;
}
