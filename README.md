# 河湖生境适宜性分级着色与沉水植物斑块叠加校核系统

面向河湖生态修复设计的桌面 GIS 工作台：把多波束测深点插值为水下地形底图，叠加**水深 / 流速 / 底质**三张判读栅格，经加权色带模型合成**四级生境适宜性**；设计师可拖拽色带断点即时调整阈值，系统即时重算分级着色，并把沉水植物斑块与不适宜区精确叠加、红框标出受影响部分、统计各等级面积并生成种植密度/需苗量表。

技术栈：**SolidJS 1.9 + TypeScript + Vite 5**，渲染 **PixiJS 7.4 + pixi-viewport 5**（WebGL）。

---

## 一、需求与功能对照

| # | 需求 | 实现 |
|---|------|------|
| 1 | 多波束高程点按河段网格插值成水下地形底图，深槽浅滩分色 | `src/core/field.ts` 生成 4,577 个多波束测点（测线+条带+噪声），`src/core/kdtree.ts` KD 树 k=12 反距离加权（IDW, p=2.0）插值到 320×70 网格；`TERRAIN_RAMP` 多段色带（深槽深蓝→浅水青→浅滩沙黄→岸滩绿） |
| 2 | 每格叠水深/流速/底质三张判读，色带合成适宜等级 | 三张独立栅格 + `src/core/suitability.ts` 评分模型：水深分段曲线（0.7–1.6 m 最优，>2.4 m 光限制骤降）、流速曲线（0.05–0.5 m/s 最优，深槽 0.15 m/s 近满分）、底质 7 类赋分；权重 水深 0.70 / 流速 0.15 / 底质 0.15，合成 0–100 分 |
| 3 | 拖拽色带断点调阈值，图面即时重算 | `src/components/RampEditor.tsx`：3 个可拖拽断点（指针捕获 + 键盘方向键 + 数字输入 + 预设动画）；store 变化经 `MapCanvas` effect → 控制器 rAF 合并 → 22,400 格重算 + 纹理上传 + 斑块叠加重建，单帧完成 |
| 4 | 导入斑块范围，按适宜等级描边并标出落在不适宜区的部分 | `src/core/geojson.ts` 支持 GeoJSON `FeatureCollection/Feature/Polygon/MultiPolygon` 与本系统导出格式；`src/core/geometry.ts` Sutherland–Hodgman 逐格精确裁剪；不适宜碎片红色填充 + **并集边界去共享边后的红色描边**（`unsuitableBoundarySegments`），同时每块按等级洗色、白色范围描边、HTML 标签显示不适宜占比 |
| 5 | 上万网格缩放平移流畅、边缘不错位 | 每张栅格 = 320×70（或同类）离屏画布，**1 单元=1 像素**，`NEAREST` 过滤，精灵精确拉伸到世界尺寸；所有栅格/矢量共用同一 viewport 变换与网格原点，单元边界与网格线严格重合；缩放平移只走 GPU 变换，重算仅在阈值/情景变化时发生并按 rAF 合并 |
| 6 | 点选任一网格弹出水深/流速/底质/适宜明细 | 画布点击（拖拽阈值 6px/700ms 区分）→ 世界坐标反算单元 → 地图内跟随浮动明细卡 + 右侧明细面板（含三因子适宜度条、水位/床面高程、得分、等级徽章）；悬停高亮 + 状态栏坐标 |
| 7 | 按生态水位切换情景，重算淹没范围与适宜边界 | 三情景（枯水 11.20 / 生态 12.06 / 高水位 12.85 m 水位站，沿程比降 0.0046）；水深 = 水面线 − 插值床面，≤0.05 m 记非淹没；实测淹没格 6,450 / 8,717 / 10,866（10.32 / 13.95 / 17.39 ha），等级边界与斑块红区联动 |
| 8 | 斑块×适宜区统计各等级面积，供种植密度表引用 | `src/core/overlay.ts` 精确多边形面积汇总：全网格等级面积、斑块内各等级面积、每斑块统计；右侧密度表 4 级密度可编辑（默认 0/3/8/12 株/m²），自动算需苗量与合计；一键导出 CSV（含分斑块明细，带 BOM 可直接 Excel 打开） |
| 9 | 图层开关独立查看地形/底质/适宜分级/斑块 | 左栏 7 个开关：地形底图、水深、流速、底质、适宜分级、斑块校核、网格线；图例随图层动态显示；斑块标签/红框随斑块开关显隐 |
| 10 | 典型校核叙事（深槽淤泥+0.15 m/s → 调阈值 → 两侧斑块红框 → 翻回上游对比） | 内置 6 个演示斑块与「校核剧本」引导卡：一键自动演练（定位深槽 → 断点 28/52/74 动画收紧到 48/60/78 → SC-01/SC-02 红区 67%/83% → 飞上游 UP-01 对照段，其得分 96.3、始终 0% 红）；也可手动拖断点、点步骤按钮、点斑块定位 |

## 二、快速开始

```bash
npm install
npm run dev        # 开发服务器 http://127.0.0.1:5173
npm run build      # 类型剥离转译 + 生产构建到 dist/（base './'，可静态托管）
npm run preview    # 预览构建产物 http://127.0.0.1:4173
```

纯模型自检（不依赖浏览器，含案例标定断言与 GeoJSON 往返）：

```bash
npm run selftest
```

重新生成示例 GeoJSON：`npm run gen:sample`（输出 `public/sample-patches.geojson`，构建时复制到 `dist/`）。

## 三、操作指南（典型校核流程）

1. 启动后默认显示**生态水位 + 地形底图 + 适宜分级 + 6 个示例斑块**，镜头为全河段 fit。
2. 点击顶栏 **「校核演练」** 或地图左下角剧本卡的 **「自动演练全流程」**：
   - 镜头飞到主深槽（x≈772 m）：该处水深 5.23 m、流速 0.14 m/s、底质淤泥、综合 30.4 分（默认断点下为「较低适宜」）。
   - 色带第一个断点（不适宜/较低界）从 28 拖到 48：深槽两侧 **SC-01 深槽左岸斑块（67%）**、**SC-02 深槽右岸斑块（83%）** 的不适宜部分立即出现红色填充与红框，右侧列表/标签/堆叠条/统计表同步。
3. 用左栏开关关掉「地形底图」「适宜分级」、只开「底质判读」，可核对深槽段淤泥（深褐）与浅滩砂/砾石分布；开「流速判读」可看到深槽缓流（浅色）与中游浅滩急流（红橙）。
4. 点剧本第 4 步 **「对比」** 或右侧斑块行的 ◎：镜头飞到上游缓流浅台地 **UP-01**（水深 1.23 m、流速 0.38、粉质黏土、96.3 分最适宜），阈值收紧后仍 0% 红——据此对比调整种植布置。
5. 顶栏水位切换 **枯水/生态/高水位**：淹没范围、水深栅格、等级边界、红区与统计全部重算（高水位下同一深槽边格得分可由 80 降至 40，徽章即时改级）。
6. **「导入斑块」** 选择自己的 GeoJSON（本地米制工程坐标，网格范围 x∈[0,1280]、y∈[0,280]）；导入后替换示例斑块并重建叠加；「示例数据」可下载样例文件，也可用「导入斑块」旁的「示例数据」链接下载 `sample-patches.geojson`；「恢复内置示例斑块」在右侧/控制器中可随时还原。
7. 点任意网格查看明细；在右侧密度表修改各等级种植密度，需苗量实时更新；**「导出 CSV」** 得到等级面积 + 密度 + 需苗量 + 分斑块统计。

地图操作：左键拖拽平移、滚轮缩放（以光标为中心）、触屏双指捏合、点击网格选格；右下角比例尺随缩放切换 10/20/50/100/200 m；右上角指北针。

## 四、架构与目录

```
src/
  main.tsx / App.tsx / styles.css
  store.ts                     # Solid store：UI 状态、断点、情景、选中格、统计、密度、Toast
  core/                        # 纯领域逻辑（无 DOM/Pixi 依赖，可被 node 自检直接打包）
    types.ts                   # 网格/情景/斑块/碎片/统计类型与底质类别色板
    rng.ts                     # 确定性 mulberry32 随机 + 值噪声
    geometry.ts                # 鞋带面积、矩形裁剪、点在多边形内
    kdtree.ts                  # 2D KD 树 + k 近邻 + IDW
    field.ts                   # 河道形态/深槽浅滩/流速/底质模型、测点生成、buildScene、演示斑块
    suitability.ts             # 评分曲线、权重、断点归一化/分级、色带工具与图例色带
    pipeline.ts               # 水位情景 → 水深 → 得分/等级 重算
    overlay.ts                # 斑块×网格碎片、等级面积统计、不适宜并集边界
    geojson.ts                 # GeoJSON 解析/导出/下载
  map/
    raster.ts                  # Canvas→Texture 栅格图层（NEAREST、1 像素=1 单元）
    controller.ts              # Pixi Application + pixi-viewport、六层栅格/矢量、拾取、相机飞行、
                               #   断点动画、故事演练、导入导出、标签/弹窗帧循环
  components/
    TopBar.tsx LeftPanel.tsx RightPanel.tsx MapCanvas.tsx
    RampEditor.tsx GradeBadge.tsx DetailPopover.tsx StoryCard.tsx
    ScaleBar.tsx StatusBar.tsx Toast.tsx
scripts/
  selftest.ts                  # 案例标定 + 不变量断言 + GeoJSON 往返（npm run selftest）
  gen-sample-geojson.ts        # 生成 public/sample-patches.geojson
  shot.mjs                     # CDP 无头截图 + DOM 状态/控制台异常采集（?demo=tight|detail|story）
  interact.mjs                 # 真实鼠标拖拽断点 / 点选 / 情景切换交互校验
  import-test.mjs              # CDP 给 file input 灌 GeoJSON 的导入校验
  ui-smoke.mjs                 # 图层开关 / 滚轮缩放 / CSV 导出冒烟
  fixtures/custom-patches.geojson
shots/                         # 上述校验产生的截图证据（tight2/detail/interact-*/imported-custom/ui-*）
public/sample-patches.geojson  # 6 个示例斑块（与内置演示数据同源）
```

**响应式桥接**：`MapCanvas` 用三个 `createEffect` 分别订阅 `ui.breaks / ui.scenario / ui.layers`，调用控制器；控制器把统计快照写回 store，右侧面板与标签据此更新。高频的断点拖动经 `requestAnimationFrame` 合并为重算帧。Pixi 图层为命令式对象，不进入 Solid 响应式系统，避免每格数据触发框架开销。

**性能要点**：栅格纹理最大 320×70 像素（上传量极小），缩放由 GPU 完成；矢量图形仅在斑块集合或等级变化时重建（碎片约千级、边界线段去重）；标签/比例尺/弹窗位置在单一 rAF 循环中投影更新；构建产物 gzip 约 185 KB（含 Pixi）。

## 五、数据与模型说明

- 本系统内置数据为**确定性合成演示数据**（固定随机种子），用于完整演示与自动化校核；接入真实项目时，替换 `buildScene` 的测点/栅格来源即可：多波束点可直接喂给 `KdTree + idwInterpolate`，水深/流速/底质栅格可按相同 `GridSpec`（cols/rows/cell/x0/y0）生成 `Float32Array/Uint8Array`。
- 坐标约定：本地工程坐标（米），网格原点 (0,0)，范围 1280×280 m，单元 4 m；GeoJSON 斑块使用同一坐标系（若为经纬度需先做投影/仿射变换）。
- 适宜性模型参数（曲线锚点、权重、默认/案例断点）集中在 `src/core/suitability.ts` 与 `src/core/field.ts`，可按项目生态阈值标定；`npm run selftest` 会打印锚点与各斑块等级面积分布，便于标定。

## 六、已执行的验证（Windows + Chrome 158 无头 / SwiftShader WebGL）

- `npm run build` 通过（502 模块）；`npm run selftest` 全部断言 PASS（案例链路、锚点事实、GeoJSON 往返）。
- CDP 真实交互：拖拽断点 28→44/48 后 SC-01/SC-02 红区由 0% 升至 63–67% / 80–83%，统计表与需苗量即时刷新；画布点选弹出明细；高水位切换后淹没格 10,866、选中格 40.2 分徽章正确改级；图层开关/滚轮至 838%/CSV 导出/GeoJSON 导入 2 块自定义斑块均通过，会话无运行时异常（Toast 空值边界问题已修复并回归）。
- 关键截图见 `shots/`：`tight2.png`（收紧阈值红框主画面）、`detail.png`（深槽锚点明细）、`story-red.png` / `story-end.png`（自动演练两帧）、`interact-drag-stats.png`（拖拽后密度表联动）、`imported-custom.png`（自定义导入）、`ui-substrate-only.png`（底质单图层）、`ui-zoomed.png`（838% 网格对齐）。
