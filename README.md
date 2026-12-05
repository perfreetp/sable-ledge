# 燎原电竞公会 · 赛季活动运营平台

一个面向**电竞公会运营、战队队长、参赛队员**三类角色的赛季活动运营平台：
运营创建赛季并配置报名截止 / 段位门槛 / 分组规则，队长替战队报名并提交队员名单，队员在个人页确认参战。
前端 Vue 3 + Element Plus，本地模拟接口服务使用 Node 内置 SQLite（`node:sqlite`，零第三方服务端依赖）。

## 需求实现对照

| 需求 | 实现 |
| --- | --- |
| Vue3 + Element Plus | `web/`（Vue 3.5 + Element Plus 2.9 + Pinia + Vue Router + Axios + Vite 6） |
| 本地模拟接口 + SQLite | `server/server.js`：Node 内置 `http` + `node:sqlite`，数据库 `server/esports.db`，首启自动建表并播种 2 个赛季 / 6 支战队 / 7 条报名 / 12 条积分榜 / 6 个身份 |
| 三类角色、三四个页面串起来 | 4 个路由页：**赛季主页** `/`、**报名中心** `/registrations`、**运营台** `/admin`、**个人中心** `/me`；导航与跨页跳转（个人中心/主页 → 报名页自动打开对应抽屉）串联完整流程 |
| 运营建赛季并配置截止、段位门槛、分组规则 | 运营台「赛季配置」标签 + `SeasonFormDialog`：报名截止（日期时间）、段位门槛（青铜~王者）、分组规则（段位区间 / 积分蛇形 / 手动）及说明、每队人数上下限、奖金池、主题色、简介 |
| 队长报名并提交队员名单 | 报名中心「为我的战队报名 / 管理我的报名」+ `RegistrationDrawer` 名单编辑器（昵称、游戏 ID、段位、位置、增删行）；队长只能以自己绑定战队名义创建 |
| 队员个人页确认参战 | `/me` 队员视图列出所属名额，「确认参战 / 撤回确认」，服务端校验只能确认本人条目；导航角标显示待确认数 |
| 统一设计稿风格、主题变量集中管理 | `web/src/styles/tokens.css`：主色/圆角/间距/字号/阴影/布局全部为 CSS 变量；组件只引用变量；并映射 Element Plus 变量 |
| 亮色/暗色 × 两套品牌皮肤 | `data-theme="light|dark"` × `data-skin="nebula|ember"`（星焰紫 / 熔岩橙），ThemeSwitcher 弹层切换，选择持久化到 localStorage |
| 切换不闪白、不跳滚动 | `index.html` 内联引导脚本在首次绘制前设置属性与内联底色（四组主题×皮肤底色映射）；切换只改属性/CSS 变量，不刷新、不重排；E2E 实测滚动 600→600 |
| 桌面/平板/手机三档断点 | 断点 1024 / 768（`useBreakpoint.js` 与 `base.css` 媒体查询一致）：桌面固定完整侧边导航（左右两栏）；平板收成 76px 图标栏；手机顶部栏 + 底部 4 项标签栏 |
| 报名表桌面横向表格、窄屏卡片 | ≥768px 为 Element 表格（列多、容器横向滚动）；<768px 自动切换为报名卡片列表 |
| 积分榜手机两列卡片、桌面完整表格可横向滚动 | 赛季主页：手机 `grid-template-columns: repeat(2,1fr)` 卡片；桌面 8 列完整表格，`.table-scroll` 内 `min-width:860px` 横向滚动（实测 scrollWidth 860 / clientWidth 672） |
| 路由切换保留筛选与滚动，返回还原 | 筛选状态在 Pinia `useViewStore`、视图 `<keep-alive>` 缓存；路由 `scrollBehavior` + 离开位置缓存 Map；浏览器后退用 `savedPosition`。E2E 实测关键词筛选与滚动位置均还原 |
| 接口请求带当前身份 | Axios 请求拦截器统一注入 `X-User-Id`（来自身份 store / localStorage）；布局内 IdentitySwitcher 可在 6 个模拟账号间切换 |
| 队长只能改自己战队，越权 403 并弹提示 | 服务端 `PUT /api/registrations/:id` 强制鉴权：运营任意、队长仅限 `captain_id` 或绑定 `team_id` 匹配；越权返回 403 + 中文 message 并写审计日志；前端响应拦截器统一 `ElMessage.error`；只读抽屉内还提供「越权保存」演示按钮，E2E 实测弹出 `权限拦截（403）：无权修改其他战队的报名…` |
| 人数不够标出缺口 | 每条报名按赛季 `min_roster` 计算 `gapCount`，表格/卡片/主页提醒/运营审核均显示「缺 N 人」徽章（缺 1 琥珀色、缺 ≥2 红色）；种子中雷霆缺 1、毒牙缺 2 |

## 快速开始

要求 **Node.js ≥ 22.5**（使用内置 `node:sqlite`；开发机实测 Node 26 可用）。

### 方式 A：一键同时启动前后端（推荐）

```bash
# 仓库根目录
npm install --prefix web      # 安装前端依赖（服务端零依赖，无需安装）
npm run dev                   # = node scripts/dev.mjs，同时拉起 API(8797) 与 Vite(5173)
```

打开 <http://127.0.0.1:5173> 即可。`/api` 由 Vite 代理到 `http://127.0.0.1:8797`。
Windows 也可直接双击根目录的 `start-dev.bat`。

### 方式 B：两个终端分别启动

```bash
# 终端 1：模拟接口 + SQLite（首次启动自动播种）
node server/server.js                # http://127.0.0.1:8797

# 终端 2：前端
cd web
npm install
npm run dev                          # http://127.0.0.1:5173
```

端口被占用时可用环境变量覆盖：`PORT=8798 node server/server.js`，并以 `API_PORT=8798 npm run dev --prefix web` 启动前端代理。

### 方式 C：构建后单端口运行（API 直接托管 dist）

```bash
npm run build:web                    # 产物在 web/dist
node server/server.js                # 打开 http://127.0.0.1:8797 即为完整平台（含 SPA 回退）
```

## 模拟身份（请求头 X-User-Id）

左下角 / 手机右上角的身份切换器可在 6 个账号间切换，所有请求即时携带新身份：

| 账号 ID | 姓名 | 角色 | 绑定战队 | 演示用途 |
| --- | --- | --- | --- | --- |
| `u_ops_1` | 林岚 | 公会运营 | — | 创建/编辑赛季、审核报名、查看审计日志（含 403 记录） |
| `u_cap_1` | 赵锋 | 战队队长 | 烈焰战队 BLZ | 默认身份；管理本队 5 人名单；打开**寒霜**报名可体验越权 403 |
| `u_cap_2` | 苏寒 | 战队队长 | 寒霜战队 FST | 另一支队长，可正常编辑自己的 6 人名单 |
| `u_mem_1` | 陈默 | 参赛队员 | 烈焰战队 | 个人页对 S7 名额「确认参战」（种子初始为未确认） |
| `u_mem_2` | 周野 | 参赛队员 | 烈焰战队 | 名单内但无个人页条目关联操作（可测本人校验） |
| `u_mem_3` | 江离 | 参赛队员 | 寒霜战队 | 已确认状态示例 |

> 也可以直接用 curl 调试，例如：
> `curl -H "X-User-Id: u_cap_1" http://127.0.0.1:8797/api/registrations`
> 越权：`curl -X PUT -H "X-User-Id: u_cap_1" -H "Content-Type: application/json" -d "{}" http://127.0.0.1:8797/api/registrations/r_frost_s7` → 403

## 推荐体验路线

1. 默认以**赵锋（烈焰队长）**进入赛季主页：看秋焰杯 Hero 倒计时、积分榜（桌面表格可横向滚动）、右侧「我的参战 2/5 确认」与缺口提醒。
2. 进**报名中心**：筛选/搜索/「只看缺口」；表格中雷霆 `缺 1 人`、毒牙 `缺 2 人`。
3. 打开**寒霜战队**（别队）→ 抽屉为只读 → 点底部「点此发起一次越权保存」→ 顶部弹出 **403 权限提示**；运营台「操作日志」可看到该拦截记录。
4. 用身份切换器切到**苏寒（寒霜队长）**→ 打开寒霜报名 → 可编辑名单并保存。
5. 切到**陈默（队员）**→ 个人中心 → 「确认参战」→ 导航角标减少；再切回赵锋可看到确认进度变化。
6. 切到**林岚（运营）**→ 运营台 → 创建赛季（配置截止/门槛/分组）→ 报名审核通过/驳回 → 操作日志审计。
7. 左下角主题切换：亮/暗 × 星焰紫/熔岩橙，观察整页无白闪、滚动位置不变；拖动窗口到 820px（图标栏）与 390px（底部标签栏 + 卡片化）。
8. 在报名中心设置筛选并滚动后，切到别的页面再返回（或浏览器后退），筛选与滚动位置均还原。

## 目录结构

```
workspace/
├── package.json                # 根脚本：npm run dev 一键拉起前后端
├── scripts/dev.mjs             # 零依赖并发启动器（API + Vite，带前缀日志与进程清理）
├── start-dev.bat               # Windows 双击启动
├── README.md
├── server/
│   ├── server.js               # HTTP 路由 + 鉴权 + SQLite 建表/种子 + 静态托管 dist
│   ├── package.json
│   ├── esports.db              # 运行时 SQLite（自动生成，已 gitignore）
│   └── eep.db                  # 环境中无关任务的遗留库，本平台不使用
├── web/
│   ├── index.html              # 含首屏主题引导脚本（防白闪）
│   ├── vite.config.js          # 5173 + /api 代理 8797（API_PORT/PORT 可覆盖）
│   ├── package.json
│   └── src/
│       ├── main.js / App.vue
│       ├── styles/tokens.css  # 设计令牌：主题×皮肤变量 + Element Plus 映射
│       ├── styles/base.css    # 布局、三档断点、表格/卡片/徽章等通用样式
│       ├── constants/meta.js   # 段位/位置/状态/皮肤字典与格式化
│       ├── api/http.js        # Axios：X-User-Id 注入、403 等统一弹提示
│       ├── api/index.js       # 接口封装
│       ├── stores/            # theme / identity / season / view(Pinia)
│       ├── router/index.js     # 路由 + 滚动位置缓存
│       ├── composables/useBreakpoint.js
│       ├── layouts/AppLayout.vue   # 侧栏/图标栏/手机顶栏+底部标签 + keep-alive
│       ├── components/         # IdentitySwitcher / ThemeSwitcher / RegistrationDrawer /
│       │                       # SeasonFormDialog / StatusTag / GapBadge
│       └── views/             # SeasonHome / Registrations / AdminConsole / PlayerCenter
└── tools/e2e/                  # Playwright 冒烟测试（playwright-core 驱动本机 Chrome）
    ├── smoke.mjs               # 54 项断言全流程
    ├── mobile-check.mjs        # 手机布局定向检查
    └── shots/                  # 测试截图
```

## 主要 API（均需 `X-User-Id`，除 `/api/health` 外）

- `GET /api/meta`、`GET /api/users`、`GET /api/me`
- `GET/POST /api/seasons`、`GET/PUT /api/seasons/:id`（写操作仅 operator）
- `GET /api/seasons/:id/standings`
- `GET /api/registrations`（`seasonId/status/group/keyword/mine`）、`GET /api/registrations/mine`、`GET /api/registrations/:id`
- `POST /api/registrations`（队长强制本人战队）、`PUT /api/registrations/:id`（归属鉴权 + 名单全量同步）
- `POST /api/roster/:memberId/confirm | unconfirm`（仅本人）
- `GET /api/my/overview`、`GET /api/audit-logs`（仅运营）

统一响应信封 `{ "code": 0, "data": ... }`；错误为对应 HTTP 状态 + `{ code, message }`，403 表示越权。

## 数据重置

停止服务后删除 `server/esports.db`、`server/esports.db-wal`、`server/esports.db-shm`，再次启动即重新播种（种子时间相对当前日期生成，保证报名截止/倒计时始终有效）。

## 端到端验证

`tools/e2e` 下已安装 `playwright-core`（不下载浏览器，直接驱动本机 Chrome/Edge）：

```bash
cd tools/e2e
npm install            # 若尚未安装
node smoke.mjs         # 54 项断言：渲染、三档断点、主题/皮肤与滚动保持、筛选/滚动记忆、
                       # 403 弹窗、身份切换、确认参战、运营台、审计日志；截图输出到 shots/
node mobile-check.mjs  # 手机倒计时/溢出/底部栏遮挡定向检查
```

最近一次完整运行结果：**54/54 通过，无未捕获页面错误**（控制台唯一 403 为脚本主动发起的越权演示）；`npm run build` 亦通过。
