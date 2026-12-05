# 术后麻醉复苏随访门户(PACU Follow-up Portal)

面向**麻醉随访护士、麻醉医生、质控人员**三类角色的术后复苏随访闭环系统。
前端 React + Zustand + React Router,后端零依赖 Node(内置 `node:sqlite` + `node:http`),数据落 SQLite。

---

## 一、快速启动

```bash
# 1. 启动后端(同时托管前端构建产物,默认 http://127.0.0.1:3210)
cd server
npm start

# 2. 前端(另开终端)—— 二选一
cd client
npm install
npm run dev      # 开发模式(http://localhost:5173,/api 代理到 3210)
npm run build    # 生产构建到 client/dist,由后端直接托管
```

生产方式只需:`cd client && npm run build`,然后 `cd server && npm start`,浏览器打开 <http://127.0.0.1:3210>。

> Node 版本需 ≥ 22.5(使用内置 `node:sqlite`,无需编译原生模块,后端零外部依赖)。

重置演示数据:`cd server && npm run reset`。

---

## 二、角色与业务闭环

| 角色 | 登录账号 | 能看到的页面 | 数据范围 |
| --- | --- | --- | --- |
| 麻醉随访护士 | 林晓燕 / 周敏 | 护士工作台、病人列表、性能看板 | 仅分配给自己的随访任务 |
| 麻醉医生 | 陈志远 / 李建国 | 我的病人趋势、病人列表、性能看板 | 仅本人负责麻醉的病人 |
| 质控人员 | 王质控 | 质控总览、全量病人、性能看板 | 全院全部数据 |

**闭环流程**:护士在工作台查看待随访病人 → 登记 Aldrete 复苏评分(五项 0–2 分)+ 不良反应 →
提交后工作台列表与质控统计通过 Zustand `dataVersion` 广播**同步刷新** → 医生查看本人病人趋势 →
质控监控完成率、按日期/评分档位筛选并导出 CSV。角色越权在前端路由守卫与后端接口**双重强制隔离**(后端返回 403)。

页面(按路由拆包,各自独立 chunk):

1. `/login` 身份选择
2. `/workbench` 护士工作台(待随访/已完成/全部,窗口化 + 无限分页 + 评分登记弹窗)
3. `/patients`、`/patients/:id` 病人列表与详情(生命体征曲线、随访照片、随访时间线)
4. `/doctor` 医生工作台(病人复苏趋势、每日量与平均分)
5. `/qc` 质控总览(完成率、档位/不良反应分布、14 天趋势、护士工作量、筛选、CSV 导出)
6. `/` 性能对比看板

---

## 三、前端优化:开启 / 关闭双模式对比

顶栏可一键切换,切换会整页刷新并重新计量,两种模式共用同一份动态 `import()` 代码,差异只在加载时机:

| 维度 | ⚡ 优化开启(默认) | 📦 优化关闭 |
| --- | --- | --- |
| 路由 JS | `React.lazy` 按路由拆包,进哪个页面才拉哪个 chunk | 启动即预载全部 7 个路由 chunk |
| 业务数据 | 各场景独立接口,列表接口分页、滚动到底拉下一页 | 启动调用一次 `/api/bulk` 拉全量,之后本地过滤/切片 |
| 首屏 JS 体积 | 小(实测约 **232 KB**) | 大(实测约 **270 KB**,开启模式省约 **14%**) |

性能看板(`/`)直接展示并对比:首屏渲染时间 **FCP**、**LCP**、首屏 JS/CSS/图片资源体积、
接口请求数与载荷、总传输量,以及已加载 chunk 清单和请求瀑布;快照存 localStorage,两种模式各跑一次即可同页对照。

---

## 四、需求点与实现位置

| 需求 | 实现 |
| --- | --- |
| 路由拆包懒加载,工作台/详情独立加载 | `src/router.jsx` 的 `React.lazy` + 动态 import;Vite 为每页生成独立 chunk |
| 详情页体征曲线/照片骨架屏占位 | `src/components/Skeleton.jsx`;图表组件 `charts/Charts.jsx` 独立 chunk,`Suspense` 内懒加载 |
| 图片按可见区域懒加载 + 占位色块 | `src/components/LazyImage.jsx`:IntersectionObserver + 负向 rootMargin 安全区,hue 渐变色块占位,加载淡入、失败可重试 |
| 上百条列表窗口化,只渲染可见行 | `src/components/VirtualList.jsx`:固定行高 + 绝对定位,仅渲染视口 ± overscan 行 |
| 滚动到底接口分页 | `useInfiniteList`(`src/hooks/useApi.js`):IntersectionObserver 哨兵(以滚动容器为 root)+ 页码累积 |
| 首页展示 FCP / 首屏资源体积,双模式对比 | `src/lib/perf.js`(Paint Timing / LCP / Resource Timing)+ `src/pages/Home.jsx` |
| 请求层统一加载态/错误态 | `src/lib/http.js` 统一封装;`useApi`/`useInfiniteList` 输出 loading/error/retry |
| 断网提示重试并保留已加载内容 | 顶栏"模拟断网"开关 + 真实 `offline` 监听;请求失败保留旧数据,展示离线横幅与重试 |
| 护士提交后工作台/质控同步刷新 | `submitFollowup` 成功后 `bumpData()`,各页订阅 `dataVersion` 自动重拉;bulk 缓存同步失效 |
| 质控按日期/档位筛选并导出 | `src/pages/Quality.jsx`,前端筛选 + 后端 `stats/overview` 支持;导出带 BOM 的 CSV(Excel 兼容中文) |
| 角色不同页面与数据范围不同 | 路由 `RequireRole` 守卫 + 后端 `patientScope/followupScope` SQL 过滤 + 403 校验 |

---

## 五、后端接口(均带 `X-User-Id` 头识别身份)

- `GET /api/users` 人员目录
- `GET /api/patients` / `GET /api/patients/:id` 病人(分页、搜索、角色隔离)
- `GET /api/patients/:id/vitals` 生命体征 · `GET /api/patients/:id/photos` 照片元数据
- `GET /api/photos/:id` 动态生成的 SVG 模拟影像(带 hue 占位色)
- `GET /api/followups` 随访任务(分页、状态/病人/日期/档位筛选、角色隔离)
- `GET /api/followups/:id` 任务详情
- `POST /api/followups/:id/submit` 护士提交评分与不良反应(校验角色、归属、重复提交)
- `GET /api/stats/overview` 质控统计(完成率、档位、不良反应、14 天趋势、护士工作量)
- `GET /api/bulk` 优化关闭模式的全量数据一次返回
- `GET /api/health` 健康检查(无延迟,用于断网恢复探测)

接口自带 180–500ms 模拟延迟,便于观察骨架屏与加载态。

---

## 六、端到端验证

`e2e/` 目录内置 Playwright 脚本(复用系统 Chrome,30 项断言),覆盖拆包/全量双模式、窗口化、
无限分页、提交联动、骨架屏、图片懒加载、断网重试、角色隔离、筛选导出、零控制台错误:

```bash
cd e2e
npm install
node run.mjs     # 需先启动后端;脚本会自动重置其产生的测试数据(基于 E2E 标记)
```

最新结果:**30/30 通过**。
