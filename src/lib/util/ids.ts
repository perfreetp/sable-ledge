let counter = 0;

/** 生成带前缀的稳定 id（同一次运行内唯一）。几何 DTO 用它做 React key 与 memo 索引 */
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter.toString(36)}`;
}

/** 重置计数器（仅供测试用，保证断言稳定） */
export function resetUidCounterForTest(): void {
  counter = 0;
}
