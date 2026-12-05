# 质谱谱图复核工作台（MS Spectrum Review Workbench）

面向质谱检测实验室的谱图复核系统：分析员上传一级（MS1）/ 二级（MS2）谱图并校准峰表，
主管复核、手写签字放行或退回并填写意见；谱图双采集叠加、横轴缩放、峰高归一、
两侧峰表按保留时间逐行对齐比对（丰度偏差 > 15 个百分点标黄、选中行双向联动加亮），
全流程审计留痕，支持亮/暗 × 质谱青/靛蓝四套主题与端点配置。

## 技术栈

- 前端：React 18 + TypeScript + Vite 5 + Ant Design 5 + React Router 6，图表为自研 SVG（无第三方图表库）
- 后端：Node.js 原生 `http` + 内置 `node:sqlite`（Node ≥ 22.5，本机 Node 26 已验证），零运行时依赖
- 数据：SQLite 文件 `server/data/msrw.sqlite`，首次启动自动建表并写入 6 张复核单的演示剧本
  （含待复核 / 校峰中 / 已退回（退回意见挂 MS1 v1）/ 已放行（含签字）等状态与完整审计链）

## 本地运行

```bash
npm install

# 方式 A：前后端分离（推荐开发）
npm run server     # 模拟接口 http://127.0.0.1:3301/api （自动播种 SQLite）
npm run dev        # 前端 http://127.0.0.1:5180 ，/api 自动代理到 3301

# 方式 B：一条命令同时启动
npm run dev:all

# 方式 C：构建后由 Node 单端口托管（API + dist 静态 + SPA 回退）
npm run build
npm start          # http://127.0.0.1:3301
```

端口可用环境变量覆盖：`PORT`（API/托管端口，默认 3301）、`HOST`、`API_TARGET`（Vite 代理目标）。

## 页面与功能

| 路由 | 模块 | 要点 |
| --- | --- | --- |
| `/cases` | 案件工作台 | 状态统计卡片、搜索/筛选、复核单列表、新建上传 |
| `/spectrum` | 谱图审阅 | MS1/MS2 与版本切换；A/B 两次采集谱线叠加；滚轮/拖拽框选/按钮横轴缩放；峰高归一；峰位标记与选中联动；版本上的退回意见横幅；校峰入口 |
| `/peaks` | 峰表比对 | 左右两张峰表按 RT 容差 0.15 min 贪心对齐、同序同行；Δ丰度徽章；>15pp 整行标黄；选中两侧同步高亮并与谱图峰位联动；<768px 折叠为卡片 |
| `/flow` | 复核流转 | 五步进度；分析员提交/整改重提；主管选退回对象（意见挂指定版本）、退回填意见、Canvas 手写签字放行；退回记录卡片；审计时间线（谁、什么时间、改了什么，含修改前后值） |
| `/settings` | 主题与端点 | 亮/暗 × 质谱青/靛蓝（CSS 变量 + AntD token 同源）；切换即时生效、localStorage 持久化、index.html 内联引导防闪白；API 地址与每次加载谱图条数（`limit`）修改立即生效并实时预览；重置演示数据 |

顶栏可切换复核单；左下角/顶栏可切换「分析员 林知夏 / 主管 周砚舟」身份（接口按角色鉴权）。

## 主要 API

- `GET /api/health`、`GET /api/users`
- `GET /api/cases?status=&q=&limit=`、`GET /api/cases/:id`（含版本/采集曲线/峰表/流转/审计）
- `GET /api/spectra?limit=&offset=&caseId=`（谱图采集记录，条数配置生效处）
- `POST /api/cases`（建单+首批谱图，支持 CSV 解析后的点/峰数据或 `mock:true` 模拟谱）
- `POST /api/cases/:id/versions`（上传新版本）、`PUT /api/peaks/:id`（校峰，写审计）
- `POST /api/cases/:id/submit`、`POST /api/cases/:id/review`（approve 需 signature；reject 需 comment + level/versionId）
- `POST /api/admin/reset`（清库并重新播种）

上传文件支持 CSV/TXT：曲线两列 `rt,intensity`（自动检测峰位），或峰表 `rt,height,abundance,mz,assignment`（表头中英文均可）。

## 响应式断点

- 桌面 ≥1200px：固定侧边导航，峰表左右双栏
- 平板 768–1199px：导航收为抽屉，峰表上下堆叠，图表自适应
- 手机 <768px：峰表折叠为卡片，统计两列，弹窗近全屏，无横向溢出

## 自检

`D:/ccfb/runs/46894/verify/e2e-check.cjs`（Playwright + 本机 Chrome）覆盖 36 项断言：
三视口截图、黄行/联动/缩放/归一、建单→校峰→提交→退回→重提→签字全链路、
四主题切换与刷新持久化、端点条数即时生效、控制台错误与横向溢出检查。
