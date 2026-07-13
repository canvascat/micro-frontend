export function warn(msg: string, ...args: unknown[]) {
  console.warn(`[sandbox]: ${msg}`, ...args);
}
