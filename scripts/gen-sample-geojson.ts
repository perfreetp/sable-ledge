/* 生成 public/sample-patches.geojson 供“导入斑块”功能测试与用户参考 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildScene } from '../src/core/field';
import { patchesToGeoJson } from '../src/core/geojson';

// npm 脚本始终从项目根目录运行
const out = resolve(process.cwd(), 'public/sample-patches.geojson');
mkdirSync(resolve(process.cwd(), 'public'), { recursive: true });
const scene = buildScene();
const geojson = patchesToGeoJson(scene.patches);
writeFileSync(out, geojson, 'utf8');
console.log(`written ${out} (${scene.patches.length} patches, ${geojson.length} bytes)`);
