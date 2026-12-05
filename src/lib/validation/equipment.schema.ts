import { z } from 'zod';

/** 外部边界 schema（导入 JSON）。运行时校验 + 跨字段规则，错误可定位到具体档位 */

const mmSchema = z.number().positive('尺寸必须为正数（mm）');
const lineStyleSchema = z.enum(['solid', 'dashed', 'dashDot', 'dotted']);

const tubeSchema = z.object({
  outer: mmSchema,
  wall: mmSchema,
  section: z.enum(['square', 'round']),
});

const holeSchema = z
  .object({
    spacing: mmSchema,
    diameter: mmSchema,
    firstHoleHeight: mmSchema,
    columnHeight: mmSchema,
  })
  .superRefine((h, ctx) => {
    if (h.firstHoleHeight >= h.columnHeight) {
      ctx.addIssue({ code: 'custom', message: '首孔高度必须小于立柱高度' });
    }
    if (h.diameter >= h.spacing) {
      ctx.addIssue({ code: 'custom', message: '孔径必须小于孔间距' });
    }
  });

const levelSchema = z
  .object({
    id: z.string().min(1),
    index: z.number().int().nonnegative(),
    holeIndex: z.number().int().nonnegative(),
    hookHeight: mmSchema,
    loadCapacity: z.number().nonnegative(),
    lineStyle: lineStyleSchema,
    applicableHeightBand: z.object({ from: mmSchema, to: mmSchema }),
    label: z.string().optional(),
  })
  .superRefine((lv, ctx) => {
    if (lv.applicableHeightBand.from >= lv.applicableHeightBand.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['applicableHeightBand'],
        message: '适用身高段下限必须小于上限',
      });
    }
  });

const footprintSchema = z.object({
  width: mmSchema,
  depth: mmSchema,
  safetyZone: z
    .object({ front: mmSchema, rear: mmSchema, left: mmSchema, right: mmSchema })
    .optional(),
});

const equipmentSchema = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    manufacturer: z.string().optional(),
    model: z.string().optional(),
    tube: tubeSchema,
    holes: holeSchema,
    levels: z.array(levelSchema).min(1, '至少需要一个调节档位'),
    footprint: footprintSchema,
    baseHeight: mmSchema,
    origin: z.object({ x: z.number(), y: z.number() }),
    rotationDeg: z.number().default(0),
  })
  .superRefine((eq, ctx) => {
    // 档位 index 唯一且升序
    const indices = eq.levels.map((l) => l.index);
    if (new Set(indices).size !== indices.length) {
      ctx.addIssue({ code: 'custom', path: ['levels'], message: '档位 index 必须唯一' });
    }
    const sorted = indices.every((v, i) => i === 0 || v > indices[i - 1]);
    if (!sorted) {
      ctx.addIssue({ code: 'custom', path: ['levels'], message: '档位必须按 index 升序' });
    }
    // 挂钩高度 ≈ 首孔高度 + holeIndex*spacing（容差 1mm）
    for (const lv of eq.levels) {
      const expected = eq.holes.firstHoleHeight + lv.holeIndex * eq.holes.spacing;
      if (Math.abs(lv.hookHeight - expected) > 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['levels'],
          message: `档位 ${lv.index} 挂钩高度 ${lv.hookHeight} 与孔位推算值 ${expected} 不符（容差 1mm）`,
        });
      }
      const top = eq.holes.firstHoleHeight + lv.holeIndex * eq.holes.spacing;
      if (top > eq.holes.columnHeight + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['levels'],
          message: `档位 ${lv.index} 孔位超出立柱高度`,
        });
      }
    }
  });

export const documentSchema = z.object({
  schemaVersion: z.literal(1),
  units: z.literal('mm'),
  equipments: z.array(equipmentSchema).min(1, '文档至少包含一台器械'),
  room: z.object({ width: mmSchema, depth: mmSchema }).optional(),
});

export type DocumentInput = z.infer<typeof documentSchema>;
