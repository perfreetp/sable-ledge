# 洋流分层搬运模拟系统

一段可交互的**洋流分层搬运过程动画短片工作台**：用原生 TypeScript + Web Components 搭建界面，
用 [Babylon.js 9](https://doc.babylonjs.com/) 渲染海底地形、分层等深线流场与上万颗示踪颗粒，
并提供可拖动的时间轴、密度/速度关键帧曲线、区域框选密度增减、三种相机（含颗粒跟随轨迹）
以及面向项目汇报与科普宣传的导出能力（工程 JSON / 图文汇报 HTML / 带字幕 WebM 短片 / PNG 截图）。

> 场景设定：南海北部陆坡—海槽区。浮标 ADCP 与数值模拟给出表层 / 中层 / 底层的分层流速流向，
> 流场按水深梯度切向构造，**每层流向严格贴合等深线走向**；颗粒从陆架源区逐帧推进，
> **遇海山隆起绕行、入蜿蜒海槽汇聚**；中层与底层速度不同，颗粒群自然分出快慢。

---

## 快速开始

```bash
# 环境：Node.js 20+（开发验证使用 Node 26 / npm 11）
npm install

# 开发（Vite，默认 http://127.0.0.1:5173 ，端口被占用时自动顺延，以终端输出为准）
npm run dev

# 生产构建（先 tsc 严格类型检查，再 Vite 打包到 dist/）
npm run build

# 本地预览生产产物
npm run preview
```

推荐使用最新版 Chrome / Edge（需支持 WebGL2 与 MediaRecorder）。
无头自动化验证使用系统安装的 Chrome（`puppeteer-core` 不下载浏览器）。

## 一键自检

```bash
npm run smoke          # 模拟核心无头测试：分层速度差、绕行/汇聚指标、寻帧确定性、区域事件（14 项断言）
npm run typecheck      # 严格 TypeScript 检查
npm run check:browser  # 需先 npm run dev；Puppeteer 驱动 Chrome：交互/截图/控制台错误
npm run check:export   # 需先 npm run dev；校验 JSON/PNG/汇报HTML/WebM 四类导出产物
npm run check:follow   # 需先 npm run dev；校验跟随相机自动播放与轨迹增长
```

`shots/` 目录保存了本轮开发验证的截图（`01-frame110-orbit.png`、`02-frame185-top.png`、
`03-follow.png`、`05-region-drag.png`、`06-follow-final.png`、`diag.png`）与
`shots/downloads/` 中的示例导出物（汇报 HTML、PNG、JSON）。

---

## 功能与需求对照

| 需求 | 实现 |
| --- | --- |
| 原生 TypeScript + Web Components 界面 | 8 个自定义元素：`<cc-app>` 外壳、`<cc-timeline>`、`<cc-curve-editor>`、`<cc-layer-panel>`、`<cc-region-panel>`、`<cc-marker-panel>`、`<cc-hud>`、`<cc-view-bar>`；无任何前端框架 |
| Babylon.js 负责三维场景与时间轴驱动 | `src/babylon/SceneManager.ts` 封装 Engine/Scene/Camera/网格/点精灵；`src/sim/Simulation.ts` 以整数帧为单位确定性步进，主时钟按 30fps 累积步进 |
| 分层流速流向按深度层挂到海底地形面 | `TerrainField`（161×121 水深网格）+ `CurrentField`（三层流向网格）；三层箭头以不同颜色/高度贴地绘制，面板展示浮标 B-01/02/03 的实测流速、流向、站点 |
| 每层流向贴着等深线走 | 流向取水深梯度的切向 `(∂D/∂z, −∂D/∂x)`（流函数 ψ=D 的流线即等深线）；等深线由同一地形场 Marching Squares 提取，两者同源 |
| 中层/底层流速不同，颗粒分出快慢 | 层基础速度 表层 3.7 / 中层 2.55 / 底层 1.45 场景米·帧⁻¹，可在面板用倍率滑块调整；冒烟测试 30 帧质心位移 110 / 76 / 46 m |
| 颗粒从设定源区撒下 | `SOURCE_ZONE`（中心 (-280,300)，170×110 m）按密度曲线发射；第 0 帧另有源区密撒 + 走廊初始铺排，开场即有完整格局 |
| 沿地形坡度与层流方向逐帧推进 | 每帧速度 = 层流向×层速×速度曲线倍率×个体差异 + 地形坡降蠕移（∇D 方向，底层加权 1.9×）+ 微幅摆动 |
| 遇隆起绕行 / 遇凹槽汇聚 | 海山闭合等深线 + 浅滩滑行避让使颗粒绕丘；蜿蜒海槽的强坡度与沿槽流把颗粒导入槽内；冒烟指标：110 帧海山侧翼 665 颗、185 帧海槽内 322 颗 |
| 时间轴可拖动预览、设起止帧 | 轨道拖拽/点击寻帧（检查点 + 确定性重放）、帧号输入、逐帧、首/末帧、入点/出点手柄与按钮、区间循环；快捷键 `空格` `←/→` `Home/End` `I/O` |
| 关键帧记录密度与速度曲线变化（第 40 帧 80 颗/m²、速度 1.4× 后缓降） | 默认曲线即题目示例；两条 SVG 控制点曲线编辑器支持拖拽、双击加点/删点、恢复示例；曲线值逐帧驱动发射率与速度倍率，HUD 实时显示 |
| 颗粒密度按区域框选增减 | 「框选密度区」后在三维地形上拖拽（射线拾取地形）生成贴地矩形区域；选中区域后 `＋加密 +10 / －疏减 −10`（颗/m² 步进），在当前帧注入/移除代表颗粒并记录区域事件，拖动时间轴可确定性重放 |
| 速度曲线用控制点拉出 | `<cc-curve-editor>` 自研 SVG 编辑器，控制点可二维拖动、约束帧序、双击增删，带播放头联动与取值读数 |
| 播放时相机跟随一段颗粒看搬运路径 | 「跟随颗粒」自动选取活跃中层颗粒，相机在其来流后上方平滑跟随，黄色标记球 + 最近 720 点轨迹线；进入跟随自动播放；可随时切回自由/俯视 |
| 切俯视看整体扩散范围 | 「俯视全域」相机指数补间到近正俯视；另有自由轨道（左键旋转/右键平移/滚轮缩放，框选模式下自动让位给拖拽） |
| 导出前标记关键节点并配简短说明 | 默认 5 个叙事节点（0/40/110/185/235 帧，含题目指定的第 40 帧说明）；时间轴紫色三角与右侧面板同步，支持在当前帧添加、行内编辑、定位、删除；`M` 聚焦输入框 |
| 项目汇报 / 科普宣传导出 | ① 工程 JSON（地形参数/曲线/图层/区域/节点）；② 自包含汇报 HTML（自动在每个节点帧截图 + 内嵌 PNG + 曲线 SVG + 数据表，可离线打开/打印）；③ WebM 短片（1280×720，把 Babylon 画布与当前节点配文/帧号合成为字幕，MediaRecorder 录制）；④ 当前帧 PNG |

---

## 目录结构

```
workspace/
├─ index.html                  # 入口（<cc-app> 挂载点）
├─ package.json / tsconfig.json / vite.config.ts
├─ src/
│  ├─ main.ts                  # 引导：等待自定义元素升级 → 创建 SceneManager + Controller
│  ├─ styles.css               # 全局深色海洋指挥舱主题（布局/面板/时间轴/曲线/HUD/响应式）
│  ├─ core/
│  │  ├─ types.ts              # 全部共享类型与 Command 联合类型
│  │  ├─ defaults.ts            # 默认状态、题目示例曲线、默认关键节点、三层配置
│  │  └─ math.ts               # 确定性 RNG、曲线求值、钳制/插值/旋转、中文换行
│  ├─ sim/                     # 与 Babylon/DOM 无关的纯模拟核心（可 Node 冒烟）
│  │  ├─ terrain.ts            # 参数化水深场、配色、梯度、Marching Squares 等深线
│  │  ├─ currentField.ts       # 三层沿等深线流向场 + 浮标观测数据集
│  │  ├─ particles.ts          # SoA 颗粒场（推进/发射/区域增减/快照）
│  │  ├─ simulation.ts         # 帧步进、密度发射、区域事件、检查点寻帧
│  │  └─ smoke-entry.ts        # 冒烟测试打包入口
│  ├─ babylon/
│  │  └─ SceneManager.ts       # Babylon 场景：地形/等深线/箭头/点精灵/区域/拾取/相机/录制源
│  ├─ ui/                      # Web Components
│  │  ├─ cc-app.ts             # 外壳与整体网格布局、导出按钮
│  │  ├─ timeline.ts           # 时间轴（控制条/标尺/出入点/节点/播放头/曲线迷你条）
│  │  ├─ curve-editor.ts       # SVG 控制点曲线编辑器（密度/速度复用）
│  │  ├─ layer-panel.ts        # 分层流场与显示开关
│  │  ├─ region-panel.ts       # 区域列表与密度增减
│  │  ├─ marker-panel.ts       # 关键节点配文
│  │  ├─ hud.ts / view-bar.ts  # 实时数据 HUD / 视角工具条
│  │  ├─ store.ts              # 极简响应式 Store + 命令总线
│  │  └─ app-store.ts          # 全局单例状态树
│  ├─ app/
│  │  └─ controller.ts         # 命令分发、主时钟、键盘快捷键、UI 同步、导出流程
│  └─ export/
│     └─ exporter.ts           # JSON / 汇报 HTML / FilmRecorder 字幕合成
└─ scripts/
   ├─ smoke-sim.mjs            # 模拟核心断言（esbuild 打包 TS 入口后运行）
   ├─ browser-diag.mjs        # 浏览器引导诊断
   ├─ browser-check.mjs        # 完整交互/截图/控制台验证
   ├─ export-check.mjs        # 导出 Blob 内容与 WebM 校验
   └─ follow-check.mjs        # 跟随镜头验证
```

## 架构与数据流

```
用户操作 (DOM 事件 / 快捷键)
        │  dispatchCommand(Command)
        ▼
  commandBus (EventTarget) ──► Controller.handle
        │                          │
        │                    appStore.patch（单一状态树，组件订阅重渲染）
        │                          │
        ▼                          ▼
 <cc-* Web Components>      SceneManager.applyState / setCameraMode / setBoxMode …
                                   │
                                   ▼
                            Simulation（确定性帧）
             TerrainField → CurrentField → ParticleField
                                   │ 每帧位置/颜色/尺寸写入
                                   ▼
                     Babylon 动态点精灵 ShaderMaterial + 场景渲染
```

- **确定性与拖动预览**：模拟使用固定种子的 mulberry32；每 20 帧保存一次全量颗粒快照
  （SoA 数组 + RNG 状态 + 发射累积器）。拖到任意帧时恢复最近检查点并逐帧重放，
  区域密度事件按帧号进入事件日志，因此前进/后退/拖动结果一致（冒烟中 checksum 完全相同）。
- **曲线即关键帧**：密度曲线（颗/m²）与速度倍率曲线都是 `{f, v}` 控制点；
  密度值经 `DENSITY_EMISSION_K` 换算为每帧代表颗粒发射数，速度倍率乘到所有层的迁移速度。
  修改曲线会重建初始条件并回到第 0 帧重新演算，保证画面与曲线严格对应。
- **渲染**：颗粒为单个 `Mesh` + 自定义 `ShaderMaterial` 的 `GL_POINTS`（ Babylon 9 中
  `material.pointsCloud = true`），位置/颜色/尺寸使用动态顶点缓冲每帧上传；
  片元着色器用 `gl_PointCoord` 画软圆，按视距衰减并限幅；三层颜色与 UI 图例一致。
  等深线与流向箭头使用 `CreateLineSystem`（独立线段）；注意 Babylon 的 `CreateLines`
  会把点数组当作**一条连续折线**，独立线段必须用 LineSystem。
- **导出短片**：`FilmRecorder` 维护 1280×720 离屏 2D 画布，主循环每帧把 Babylon 画布
  `cover` 绘制进去，叠加标题、当前帧号与"最近关键节点"配文（自动中文换行），
  再用 `canvas.captureStream(30)` + `MediaRecorder`（优先 VP9/VP8 WebM）录制；
  播放到出点后自动停止并下载。录制的是干净的三维画面 + 字幕，不含界面面板。

## 模型与数据说明

- 地形为程序化合成的示意数据（非真实测深），参数集中在 `src/sim/terrain.ts` 的
  `depthAtWorld()` 与 `TERRAIN_META`：区域陆坡 `D = 95 + 0.070x + 0.075z`、
  海山隆起中心 (-150,150) relief≈62 m、次级隆起 (70,-250)、
  蜿蜒海槽中心线 `x_c(z)=200+55·sin((z-20)/170)` 加深≈82 m，叠加平滑噪声。
- 浮标观测（`createBuoyStations`）为与地形配套的合成"观测+数值模式"数据集，
  实测流速 0.09–0.52 m/s、流向角按各站位等深线切向给出；三维动画采用 30fps 时间轴的
  **示意时间缩放**（颗粒每帧位移为场景米数），关键帧倍率同时作用于流场。
- 渲染颗粒是**代表性示踪体**（上限 14 000，实测峰值约 4 000）；关键帧中的
  "颗/m²" 是物理密度参数，用于驱动发射强度与报告记录，不与渲染点数做 1:1 映射。
- 汇报 HTML 中所有截图以 dataURL 内嵌，单文件可离线打开、可直接打印为 PDF。

## 浏览器与性能

- 需要 WebGL2（Chrome/Edge/Firefox 现代版本均可）；视频录制需要 `MediaRecorder`
  （Chrome/Edge 支持 WebM VP8/VP9 最佳）。
- 真机 GPU 下每帧仅上传约 14k×(3+4+1) 个浮点数、约 20 个场景网格，流畅运行；
  无头 SwiftShader 软件渲染较慢但功能与导出均已通过自动化验证。
- 生产包因直接从 `@babylonjs/core` 根入口引入，主 chunk 约 7.4 MB（gzip ≈ 1.65 MB）；
  内部验证可用 `npm run dev`。如需进一步分包可在 `vite.config.ts` 配置
  `build.rollupOptions.output.manualChunks` 或改为 `@babylonjs/core/...` 子路径引入。

## 操作速查

| 操作 | 方式 |
| --- | --- |
| 旋转 / 平移 / 缩放 | 舞台左键拖拽 / 右键拖拽 / 滚轮（自由视角） |
| 播放暂停 | 时间轴 ▶ 按钮或 `空格` |
| 逐帧 / 首末帧 | `←` `→` / `Home` / `End` 或对应按钮 |
| 设入点 / 出点 | 播放到目标帧后点「设入点/设出点」或按 `I` / `O`；也可拖时间轴两端手柄 |
| 拖动预览 | 直接拖拽时间轴游标或在标尺轨道按下拖动 |
| 编辑曲线 | 拖动控制点；双击空白加点；双击控制点删除；「↺ 示例」恢复题目默认曲线 |
| 框选密度区 | 右上/区域面板「框选区域」→ 在地形上拖拽矩形 → 面板中 ± 调整密度；`Esc` 取消 |
| 添加关键节点 | 播放/寻帧到目标画面，右侧节点面板输入说明后「标记当前帧」或按 `M` 聚焦输入框 |
| 相机 | 右上工具条：自由视角 / 俯视全域 / 跟随颗粒（进入跟随自动播放） |
| 导出 | 顶栏：截图 PNG、工程 JSON、汇报 HTML、录制短片（录制前请先设好入/出点与节点配文） |
