# 云州市公交地铁线网一张图

基于 **SolidJS 1.9 + MapLibre GL JS 5 + Vite 7 + TypeScript** 的整市公交/地铁线网可视化与方案比选应用。
全部地理数据由 `src/data/city.ts` 以固定种子**确定性程序化生成**（虚构城市“云州市”），无需任何外部数据服务或在线地图瓦片，中文标注字形已本地化打包，可完全离线运行。

## 四个页面

| 路由 | 页面 | 能力 |
| --- | --- | --- |
| `#/` | 全市线网总览 | 9 片区、122 条道路走廊（快速/主干/次干/支路分级配色）、**22,370 个站点**（22,007 公交 + 363 地铁）、**1,292 条线路**（1,280 公交：60 骨干快线 + 320 干线 + 900 支线；10 条运营地铁 + 2 条规划地铁）。缩放层级驱动的泛化：z≈10 全市只留骨干线路与 254 个市级换乘/枢纽标注；放大到片区逐步露出干线、支线与普通站；站点名三级抽稀 + MapLibre 原生碰撞避让（变量锚点 + halo），旋转/缩放由碰撞索引统一处理，不会错位压字。左侧线路列表支持搜索与层级筛选，点击线路高亮并可带入片区页。 |
| `#/district` | 片区放大细看 | 9 片区快捷定位；总览页选中线路（默认地铁 1 号线）自动带入；点击线路/站点高亮走向与全部站点；沿线站点列表可筛选、点击飞行定位；各站按口径半径（300/500/800/1000m）渲染步行接驳圈（GeoJSON 圆多边形 + 虚线描边）；线路统计（站数/里程/片区/换乘）。 |
| `#/layers` | 图层开关与口径设置 | 公交、地铁、步行接驳、人口底图（1,672 个人口密度格网）、道路底图、标注六个开关；步行半径、标注密度（自动/稀疏/密集）、线网显示口径（随缩放展开/仅骨干/全部）、规划地铁、对比联动开关；右侧实时预览地图。所有状态写入 localStorage，切页/刷新后保持。 |
| `#/compare` | 对比视图 | 左右两张独立 MapLibre 地图并排比较任意两个片区；工具栏选择 A/B 片区、接驳半径、跨图联动开关；底部条形对比 + 指标表（线网密度 km/km²、线网里程、站点数、换乘枢纽、人口/面积步行覆盖）与领先判定。在任一图点击站点，另一张图飞行到同一坐标、弹出站点卡片并放置琥珀色联动标记（实测偏差 0m）。 |

**评审交付**：顶栏「评审交付」打开弹窗，可：
- 复制**评审链接**：完整状态（图层/口径/选中/对比片区/各图相机）经 base64url 编码进 `#/apply?r=…`，评审方打开即整页恢复到交付时的视图（含相机）并可继续交互；
- 导出**自包含评审报告 HTML**（内嵌当前已挂载地图 PNG 截图 + 状态摘要 + 双片区比选表 + 复现链接）；
- 导出状态 JSON、导出各地图 PNG（`preserveDrawingBuffer`，实测 1.5MB+）。

## 运行

```bash
npm install
npm run dev        # 开发服务器 http://127.0.0.1:5173
npm run build      # 类型检查外的生产构建（vite build），产物在 dist/
npm run preview    # 预览构建产物 http://127.0.0.1:4173
npm run typecheck  # tsc --noEmit
```

中文标注字形：`scripts/fetch-glyphs.mjs` 扫描 `src` 用字，从 MapLibre 公共字形服务按 256 码位块下载 CJK PBF 到 `public/glyphs/cjk/`（74 块，约 15MB，已随仓库/构建产物提供）。若修改了词库，重新运行 `node scripts/fetch-glyphs.mjs` 即可增量补齐。

## 冒烟验证

`scripts/smoke.mjs` 用 puppeteer-core 驱动本机 Chrome（自动探测 Chrome/Edge，SwiftShader 软件 WebGL），端到端覆盖：四页渲染与 canvas/WebGL、数据规模、PNG 导出、线路带入与站点弹窗、图层开关持久化、对比页真实鼠标点站的跨图同步、评审链接生成与整页恢复、字形/资源 404 与控制台错误。

```bash
npm run build && npm run preview &
node scripts/smoke.mjs                 # 默认 http://127.0.0.1:4173
SMOKE_URL=http://127.0.0.1:5173 node scripts/smoke.mjs   # 或对 dev 服务器
```

截图与诊断输出在 `scripts/shots/`（已 gitignore）。数据层可脱离浏览器校验：`npx esbuild scripts/gen-check.ts --bundle --platform=node --format=esm --outfile=scripts/.gen-check.mjs && node scripts/.gen-check.mjs`。

## 架构要点

```
src/
  data/        确定性数据生成（city.ts）、词库（names.ts）、地理计算（geo.ts）、
               片区指标与空间哈希覆盖（metrics.ts）、类型（types.ts）、范围常量、Context
  state/       Solid store（store.ts：状态/持久化/评审令牌编解码）+ UI 信号（ui.ts）
  map/         style.ts（图层/标注/数据源样式）、sync.ts（状态→地图命令式同步）、
               MapView.tsx（MapLibre 生命周期/点击查询/弹窗/控件/相机保存/API）、registry.ts
  components/   Header 导航、LineList、Legend、controls、ReviewDialog、Toast、Loading、icons、RouteSync
  pages/       Overview / District / Layers / Compare / Apply
  review/      report.ts（链接/JSON/PNG/HTML 报告导出）
```

性能策略：单一 GeoJSON 数据源经 MapLibre geojson-vt 分块切片；线路/站点按层级拆层并设 `minzoom` 与过滤；
状态变化只做 `setLayoutProperty/setLayerZoomRange/setData` 增量同步；对比页两张地图共享同一份数据单例；
生成器 A* 寻路使用平面距离与二叉堆，全量数据生成约 0.8s（Node）/ 浏览器内约 1s。
