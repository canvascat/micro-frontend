// @vitest-environment happy-dom

import { beforeEach, expect, test, vi } from "vite-plus/test";
import { getGlobalData, publishEvent, setGlobalData, subscribeEvent } from "../src/index.ts";

beforeEach(() => {
  delete (window as Window & { qt_global_data?: unknown }).qt_global_data;
});

test("按键设置、覆盖并读取共享数据", () => {
  setGlobalData("theme", "light");
  setGlobalData("theme", "dark");
  expect(getGlobalData<string>("theme")).toBe("dark");
});

test("传递事件载荷并支持取消订阅", () => {
  const handler = vi.fn();
  const unsubscribe = subscribeEvent("demo.message", handler);
  publishEvent("demo.message", { text: "你好" });
  unsubscribe();
  publishEvent("demo.message", { text: "不会收到" });
  expect(handler).toHaveBeenCalledOnce();
  expect(handler).toHaveBeenCalledWith({ text: "你好" });
});
