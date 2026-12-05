# 健身器械尺寸与调节范围说明图

面向采购与结构团队的器械制图应用：把厂商产品目录（框架管径、孔位间距、调节档位、占地尺寸）
按真实毫米比例绘制到场地平面，叠加按目标用户身高范围生成的人体工学包络弧线，自动检测
包络与场地动线的冲突，并让标注线自动避让、在冲突时引到侧面重新排版，最终导出 SVG / A3 PDF。

## 技术栈

- **Svelte 5**（runes 模式）+ **Vite** + **TypeScript**
- **Paper.js 0.17** 二维矢量绘制（双 `PaperScope`，俯视 / 侧立面各一）
- **zod** 导入 JSON 运行时校验；**Vitest** 纯逻辑单元测试

> Paper 0.17 自带完整类型声明（`export =`），因此 **不要安装 `@types/paper`**；
> tsconfig 已开 `esModuleInterop`，用 `import paper from 'paper'`。

## 运行

```bash
npm install
npm run dev        # 开发服务器
npm run build      # 生产构建
npm run preview    # 预览构建产物
npm run check      # 类型检查（阈值 error，a11y 警告不阻断）
npm run test       # 运行 38 个单元/端到端测试
```

## 目录结构

```
src/lib/
  types/        领域模型（器械/人因/标注/图纸/冲突/几何 DTO）
  data/         GB/T 10000-1988 国标常量表、肢段比例、ROM、内置深蹲架样例
  validation/   zod schema + JSON 导入归一化
  units/        Mm 单位、mm/cm/m 格式化、毫米↔画布 Transform2D
  geometry/     向量/包围盒/线段/弧采样/线型（纯函数，可单测）
  equipment/    俯视、侧立面几何生成器（纯函数 → DTO）
  ergonomics/   身高插值、正运动学、下蹲轨迹、凸包与活动包络
  annotation/   文字测量、障碍、正交 A* 路由、侧面通道重排、标注装配
  conflicts/    动线走廊、bounds+精确相交冲突检测、重路由策略
  sheet/        A3 版面分区、标题栏、图例
  paper/        PaperScope 引擎、DTO→Paper 渲染器、SVG 导出
  state/        runes 文档/视图/冲突状态与派生几何模型
src/components/ App、工具栏、双视口、五个属性面板、打印图纸
```

## 核心能力与设计要点

- **真实比例与单位自适应**：领域模型一律毫米，缩放只改 `Transform2D` 不缩放场景 Item，
  故线宽/虚线/箭头不随 zoom 变形；硬尺寸（管径/孔距/挂钩高）恒 mm，软尺寸按阈值切 mm/cm/m。
- **调节档位**：每档含极限挂钩高度、承重、适用身高段，用实线/虚线/点划线/点线四种线型区分；
  深蹲架第 3–7 档在侧立面生成右侧垂直挂钩高度尺寸链。
- **人体工学包络**：GB/T 10000-1988 静态肢段按身高插值，矢状面关节链正运动学生成下蹲轨迹，
  对 165–190cm 多身高样本求各关节内/外边界弧带与凸包。关节活动度（ROM）非国标内容，
  取工程参考值并在图面注明“示意不作安全认证”。
- **标注自动避让**：离屏 measureText 测量 → 障碍快照（盒+路径采样）→ 四向候选 →
  正交网格 A*（曼哈顿启发、拐弯/邻近/通道占用代价）→ 贪心回退 → 侧面通道一维装箱均布。
  纯 TS 实现、不依赖 Paper，可在 node 单测。
- **冲突检测**：动线三角化为带宽度走廊，bounds 预检 + 点包含/段相交精算，输出净距
  （负值为侵入）与严重度；blocker 触发把重点档位标注引到侧面通道重排。
- **交付**：Paper `exportSVG` 导矢量；打印走 CSS `@page A3 landscape` + HTML 标题栏/图例，
  浏览器打印请选「实际大小/100%」以保证比例。

## 数据导入

工具栏「导入 JSON」载入符合 `validation/equipment.schema.ts` 的文档。内置样例见
`src/lib/data/sample-squat-rack.json`，可作为字段模板。校验失败会在右侧列出含字段路径的中文问题。

## 验证状态

- `npm run test`：38 个测试全绿，覆盖单位格式化、几何、正运动学、A* 避让、冲突侵入量、
  zod 校验，以及端到端派生管线（含第 5 档附近包络侵入动线、强制侧面重排、标签不重叠）。
- `npm run check`：0 error。
- 无头 Chrome 实测：双 PaperScope 画布渲染、19 处冲突检出、侧面重排、A3 PDF（420×297mm）均通过。
