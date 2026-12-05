# 青岭油茶合作社 · 采收批次与榨油结算系统

面向**收果员、榨油坊记账员、理事长**三类角色的油茶采收批次管理与榨油结算系统。
React 18 + TypeScript + Ant Design 5 + Vite 实现；接口请求/返回类型由**接口契约自动生成**；
全部业务数据保存在浏览器 `localStorage`，刷新与重启浏览器后仍在。

## 一、四大页面

| 路由（HashRouter） | 页面 | 主要能力 | 可用角色 |
| --- | --- | --- | --- |
| `#/login` | 登录 | 账号密码登录、三个演示账号一键登录、跨页签退出提示 | 全部 |
| `#/batches` | 批次登记 | 统计卡片、状态/关键词筛选分页、登记/编辑地块鲜果批次、批次详情抽屉（领果时间线 + 出油信息） | 收果员可写，其余只读 |
| `#/pressing` | 榨油工序 | 工序步骤条、按批次领果（超额拦截 + 剩余可领量）、出油登记（实时出油率、等级价提示、超区间黄标复核）、工序详情 | 记账员可写，其余只读 |
| `#/settlements` | 结算单 | 台账筛选、等级价设置、出具结算单（金额实时核算 + 大写金额）、正式结算单单据查看/打印、CSV 导出、URL 联动打开单据 | 理事长可写，其余可查看/打印 |
| `#/monitor` | 请求监控 | 演练控制台、统计卡片、请求逐条记录（排队/合并/重放/缓存标记、耗时、最终状态、尝试时间线）、缓存条目检视、契约端点表 | 全部 |

## 二、演示账号（密码均为 `123456`，登录页可一键登录）

| 角色 | 账号 | 姓名 | 体验重点 |
| --- | --- | --- | --- |
| 收果员 | `shouguo` | 周建国 | 登记/编辑批次 |
| 榨油坊记账员 | `zhayou` | 林秀兰 | 领果拦截、出油率黄标 |
| 理事长 | `lishizhang` | 陈德海 | 等级价、出具结算单、打印 |

系统内置 7 个种子批次（覆盖待领果 / 榨油中 / 出油异常待复核 / 已结算）与 2 张历史结算单，
监控页「重置数据」可随时恢复初始种子。

## 三、快速开始

```bash
npm install        # 安装依赖（Node 18+，开发机已用 Node 26 验证）
npm run dev        # 启动开发服务器（默认 http://127.0.0.1:5173，端口被占会自动顺延）
npm run build      # 契约代码生成 + tsc 类型检查 + 生产构建到 dist/
npm run preview    # 本地预览生产构建（http://127.0.0.1:4173）
```

> `predev` / `prebuild` 会自动执行契约类型生成，无需手动运行。
> 若 5173 被占用，注意 Vite 实际输出的端口（本环境曾顺延到 5175）。

### 自动化验证（可选）

```bash
npm run smoke      # 48 项 API 管线/业务规则断言（esbuild 打包后在 Node 运行，含 localStorage 垫片）
```

浏览器端到端脚本（需自行 `npm i -D puppeteer-core` 并安装本机 Chrome/Edge）：

```bash
node scripts/browser-smoke.mjs        # 登录/四页/监控演练/跨页签同步/持久化，截图到 scripts/.smoke/shots
node scripts/browser-crosstab.mjs     # 聚焦双页签退出同步
node scripts/browser-tour.mjs          # 全页面与关键弹窗视觉巡览
```

当前仓库已附带这些脚本与历史截图（`scripts/.smoke/` 已被 gitignore）。

## 四、接口契约 → 自动生成类型

单一事实来源：[`contract/api-contract.json`](contract/api-contract.json)

- 声明 18 个端点的 `id / method / path / 请求体类型 / 查询类型 / 返回类型 / 鉴权 / 角色 /
  缓存 TTL / 缓存标签 / 写后失效标签`，以及枚举、中文标签、出油率合理区间、令牌有效期等常量。
- 生成器 [`scripts/generate-types.mjs`](scripts/generate-types.mjs) 输出
  [`src/api/generated/contract-types.ts`](src/api/generated/contract-types.ts)：
  全部 DTO 接口、枚举联合、`EndpointId` 联合、`EndpointTypeMap`（端点 → 请求/查询/响应类型映射）
  与带类型的 `API_CONTRACT` 文档。文件头标注 AUTO-GENERATED，请勿手改。
- 类型化客户端 [`src/api/client.ts`](src/api/client.ts) 的每个方法入参/返回都引用生成类型；
  Mock 服务 [`src/api/mock-server.ts`](src/api/mock-server.ts) 直接按同一份契约编译路由，
  保证「契约、类型、路由」三者一致。将来接入真实后端时，只需把 `http.ts` 中的传输层从
  `mockServer.handle` 换成 `fetch`（实现同一契约），排队/合并/缓存/监控逻辑全部复用。

重新生成：`npm run gen:types`

## 五、请求治理机制（`src/api/`）

统一入口 [`http.ts`](src/api/http.ts) 对每次调用按以下管线处理，全过程写入
[`monitor.ts`](src/api/monitor.ts) 的事件仓库，监控页实时订阅：

1. **缓存（列表/详情）**：契约中 `GET` 且 `cacheTtlMs > 0` 的接口按
   `method+path+稳定序列化 query` 缓存，带标签与 TTL（[`cache.ts`](src/api/cache.ts)）。
   命中直接返回并记一条「缓存命中」事件（耗时 0ms）。
2. **写后自动失效**：`POST/PUT/PATCH` 成功后按端点 `invalidate` 标签清除缓存。
   例如出具结算单同时失效 `settlement` 与 `batch` 两类缓存（批次状态联动）；
   调整等级价失效 `price`。其他页签写入业务数据时通过 `storage` 事件清空本页缓存，避免脏读。
3. **短时间重复触发合并**：以 `method+path+query+body` 为去重键，在途请求共享同一个 Promise；
   第 2..N 次调用各产生一条「已合并 → #主请求序号」事件，记录各自等待耗时与最终状态，
   Mock 端只收到 1 次真实调用。监控页「演练：重复触发合并 ×6」可一键复现（6 触发 → 1 请求 + 5 合并）。
4. **Token 过期排队 + 统一刷新重放**：令牌为本地演示用签名令牌（[`token-codec.ts`](src/api/token-codec.ts)），
   访问令牌 10 分钟过期。任一请求收到 `401 TOKEN_EXPIRED` 时发起**单飞**刷新
   （`/auth/refresh`，默认模拟 0.9s 延迟，可在监控页调 0.3–4s）；
   刷新期间到达的所有并发 401 请求等待同一个刷新 Promise，刷新成功后用新令牌**统一重放**一次。
   监控页「演练：Token 过期并发排队」会先把当前令牌改写为过期，再并发 5 个不同接口：
   实测 Mock 受理 = 5 首次 + 1 刷新 + 5 重放 = 11 次，5 条事件均带「排队 ~900ms / 重放 ×1」。
   刷新失败则清除会话并触发全局登出。
5. **请求监控**：每条调用事件含时间戳、接口名、方法路径、触发来源、机制标记、耗时、HTTP 状态、
   最终状态与逐次尝试记录（首次 401、重放 200 等），最新在前、环形保留 400 条；
   支持按 排队/合并/重放/缓存/失败 过滤与关键词搜索，展开行查看时间线。

## 六、跨页签登录同步

会话存于 `localStorage` 键 `ycoop.auth.v1`（[`auth-store.ts`](src/api/auth-store.ts)）。
监听浏览器 `storage` 事件（只在**其他**页签触发）：

- 一个页签退出登录（删除该键）→ 其他同账号页签立即收到事件、清除 React 会话、
  路由守卫跳转登录页，并弹出「检测到同一账号在另一个页签退出登录，本页已同步登出」提示；
- 刷新令牌轮换写入新会话时，其他页签也会同步到新令牌。

已用 Puppeteer 双页签实测：A 页签理事长登录 → B 页签打开即共享登录态 → B 刷新数据仍在 →
A 退出 → B 在 1 秒内自动跳到登录页（`scripts/browser-crosstab.mjs` 10/10 通过）。

> 手动测试建议：开两个浏览器页签都用 `lishizhang / 123456` 登录，在其中一个页签右上角退出，
> 观察另一个页签同步登出与提示。

## 七、核心业务规则

- **批次状态机**：`待领果 pending`（登记后）→ 首次领果自动转 `榨油中 pressing`
  （或登记出油后保持）→ 出具结算单转 `已结算 settled`。已结算批次禁止领果/改出油/重复结算；
  已开始领果的批次禁止修改基础信息。
- **领果拦截**：`本次领果量 > 批次重量 − 累计已领（剩余可领）` 时，前端表单校验直接拦截并展示
  「超出批次剩余可领量：剩余可领 X kg（批次总重 W kg，已领 P kg）」；Mock 服务端同样返回
  `400 QUANTITY_EXCEEDED` 与结构化 `details { requested, remaining, fruitWeight, pickedWeight }`，
  弹窗内再以红色 Alert 展示。支持同一批次多次部分领果，剩余量实时联动。
- **出油率与黄标复核**：`出油率 = 出油量 ÷ 累计领果（投料鲜果）重量`；
  合理区间由契约常量声明为 **4%–15%**。登记弹窗实时计算并在超区间时显示琥珀色脉冲预警与复核说明，
  提交后批次 `pressing.review=true`：工序表整行淡黄底、出油率单元格黄标 + 「待复核」标签，
  批次详情、结算单列表与正式结算单均保留复核标记（理事长仍可复核后结算）。
- **结算金额**：`金额 = 出油量 × 油品等级单价`。等级价默认取
  一级 ¥168 / 二级 ¥128 / 三级 ¥96（元/kg，理事长可在「等级价设置」维护，持久化并失效价格缓存），
  出具时可临时调整单价；金额保留两位小数并生成**人民币大写**（如 `壹万玖仟陆佰伍拾陆元整`）。
  结算单含合作社抬头、单号、批次/地块/品种/人员、重量、出油率、等级、单价、金额公式、
  大写金额与三方签字栏，可通过独立打印窗口打印 / 另存 PDF，列表可导出带 BOM 的 CSV。
- **角色权限**：UI 按角色隐藏/禁用操作并给出切换账号入口；Mock 端按契约 `roles` 强制鉴权，
  越权调用返回 `403 FORBIDDEN`（冒烟已覆盖收果员改价、记账员结算等场景）。

## 八、本地数据

| localStorage 键 | 内容 |
| --- | --- |
| `ycoop.db.v1` | 用户（含演示密码）、批次、结算单、等级价、演练设置、序列号 |
| `ycoop.auth.v1` | 当前会话（访问/刷新令牌 + 用户信息） |

首次打开自动写入种子数据；监控页「重置数据」调用 `POST /mock/reset` 恢复种子并清空内存缓存。
请求监控日志与缓存为内存态（刷新页面后监控日志清空，业务数据不受影响）。

## 九、目录结构

```
contract/api-contract.json          接口契约（唯一事实来源）
scripts/generate-types.mjs          契约 → TS 类型/契约文档生成器
scripts/smoke-entry.ts              Node 管线与业务规则冒烟（48 断言）
scripts/run-smoke.mjs               冒烟运行器（localStorage/window 垫片）
scripts/browser-*.mjs               Puppeteer 浏览器 E2E / 跨页签 / 视觉巡览
src/
  api/generated/contract-types.ts    自动生成的请求/返回类型（勿手改）
  api/contract 运行时由 API_CONTRACT 驱动
  api/http.ts                        请求管线：缓存/合并/排队刷新重放/监控埋点
  api/monitor.ts                     请求监控事件仓库
  api/cache.ts                       标签+TTL 缓存（可观察）
  api/auth-store.ts                  会话持久化 + 跨页签 storage 同步
  api/token-codec.ts                 演示令牌签发/校验/过期伪造
  api/db.ts                          localStorage 数据库与种子数据
  api/mock-server.ts                 契约路由 + 全部业务规则 + 鉴权
  api/client.ts                      类型化 API 客户端
  api/dev-tools.ts                   监控页三个演练
  auth/AuthContext.tsx               React 认证上下文
  components/StatusTags.tsx          状态/等级/角色/出油率标签
  pages/LoginPage.tsx               登录
  pages/BatchRegisterPage.tsx       批次登记
  pages/PressingPage.tsx            榨油工序
  pages/SettlementPage.tsx          结算单
  pages/MonitorPage.tsx              请求监控
  layout/AppLayout.tsx              侧边导航 + 顶栏
  utils/format.ts                    重量/金额/百分比/时间/人民币大写
  utils/doc.ts                       结算单打印窗口 + CSV 导出
  App.tsx / main.tsx / styles.css
```

## 十、需求对照自检

- [x] React + Ant Design 实现，四块页面（批次登记 / 榨油工序 / 结算单 / 登录与请求监控）
- [x] 收果员登记地块鲜果批次；记账员按批次领果、登记出油率与等级；理事长结算并出具结算单
- [x] 按接口契约自动生成请求与返回类型（`npm run gen:types`，predev/prebuild 自动执行）
- [x] Token 过期时多并发请求排队等刷新完成并统一重放（单飞刷新 + 队列复用）
- [x] 同一接口短时间重复触发合并为一次请求（在途 Promise 复用 + 逐条合并监控）
- [x] 列表/详情缓存，新增/修改成功后按标签自动失效
- [x] 同账号两页签登录，一个退出另一个同步登出（storage 事件，真实浏览器实测）
- [x] 监控页逐条列出排队/合并/重放请求，含耗时与最终状态（另有缓存/失败/尝试时间线）
- [x] 批次 待领果 → 榨油中 → 已结算 状态机
- [x] 领果超重量拦截并给出剩余可领量（前端 + 服务端双保险）
- [x] 出油率超合理区间标黄提示复核（实时预警 + 行/标签/单据标记）
- [x] 结算金额 = 出油量 × 等级价，含大写与打印
- [x] 所有数据存浏览器本地，刷新后仍在
