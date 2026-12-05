# 海底地形建模系统

原生 TypeScript + Web Components 操作界面,Babylon.js 三维地形渲染。
面向多波束测深后处理:从调查区边界圈定到地形面交付的完整流程。

## 运行

```bash
npm install
npm run dev      # 开发
npm run build    # 类型检查 + 产物构建(dist/)
npm run preview  # 预览构建产物
```

## 工作流程(左侧面板 ①→⑦)

1. **调查区边界** — 在视图中逐点单击圈定边界并闭合(或载入示例边界)。
2. **数据导入** — 导入多波束改正后水深点 CSV(`x,z,depth,lineId`)、等深线 JSON
   (`[{"depth":…,"pts":[[x,z],…]}]`)、浅地层解释点 CSV(`x,z,thickness`);也可一键载入示例数据。
3. **自适应网格与光滑** — 按边界内插初始地形面(IDW);四叉树自适应网格:
   等深线/测点密集处与陡坡、沟槽处自动加密,平缓区放稀;网格密度与光滑程度滑杆实时调节,
   同时显示网格顶点与实测水深点的贴合偏差(最大/平均/RMS),超限点红色标出。
4. **测线交叉冲突** — 检测交叉处水深点"打架"(水平 6 m 内水深差 > 0.3 m),
   按测线优先级(数值小者优先)取舍,压制落败点后重新内插。
5. **区域框选裁切** — 两个对角点框选,裁掉边缘多余部分,裁切边自动向下挤出裙边封口,不露空。
6. **沉积层界面** — 按浅地层剖面解释的界面厚度叠到地形面之下,滑杆调节层间显示厚度,
   可切换地形半透明观察层位。
7. **交付导出** — 网格密度、光滑参数定稿后,导出地形 OBJ / GLB(真实坐标,含封口)
   与参数 JSON,交勘察单位做路由和基础设计。

## 结构

```
src/
  types.ts            数据类型(坐标约定:x 东,z 北,y 上 = -水深)
  geo/
    spatial.ts        空间哈希 / 多边形
    interpolate.ts    IDW 内插
    quadtree.ts       自适应四叉树网格(限层差 + 裂缝缝合)
    smooth.ts         拉普拉斯光滑(边界钉住)
    deviation.ts      顶点-测点贴合偏差与着色
    conflicts.ts      测线交叉冲突检测与取舍
    skirt.ts          边界/裁切边封口裙边
    sampleData.ts     示例数据(解析海底 + marching squares 等深线)
  scene/terrainScene.ts   Babylon.js 场景
  ui/components.ts        全部 Web Components 面板
  main.ts                 主控:状态 + 管线编排
test/smoke.ts         管线冒烟测试(esbuild 打包后 node 运行)
```
