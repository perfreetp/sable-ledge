/**
 * 冒烟测试入口（仅被 scripts/smoke-sim.mjs 打包使用，不进入浏览器产物）。
 */
export { Simulation } from './simulation';
export { TerrainField, depthAtWorld, DOMAIN } from './terrain';
export { CurrentField } from './currentField';
export { ParticleField } from './particles';
export {
  DEFAULT_DENSITY_CURVE,
  DEFAULT_VELOCITY_CURVE,
} from '../core/defaults';
