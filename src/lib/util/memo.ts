/** 浅比较缓存：输入引用不变则直接返回上一次结果，避免重复计算几何/标注 */
export function memoizeOne<Args extends unknown[], R>(
  fn: (...args: Args) => R,
  isEqual: (a: Args, b: Args) => boolean = shallowEqualArgs,
): (...args: Args) => R {
  let lastArgs: Args | null = null;
  let lastResult: R;
  return (...args: Args): R => {
    if (lastArgs && isEqual(lastArgs, args)) return lastResult;
    lastResult = fn(...args);
    lastArgs = args;
    return lastResult;
  };
}

function shallowEqualArgs(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
