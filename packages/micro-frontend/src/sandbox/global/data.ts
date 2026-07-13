import { nativeWindow as rawWindow } from "./env";
import { globalDataKey } from "../constant";

const nativeWindow = rawWindow as Window & typeof globalThis & { [globalDataKey]: any };

// 全局数据共享
export const setGlobalData = <T>(key: string, value: T) => {
  const globalData: Record<string, unknown> = nativeWindow[globalDataKey] ?? {};
  globalData[key] = value;
  nativeWindow[globalDataKey] = globalData;
};

export const getGlobalData = <T = unknown>(key: string): T | undefined => {
  const globalData: Record<string, unknown> = nativeWindow[globalDataKey] ?? {};
  return globalData[key] as T | undefined;
};
