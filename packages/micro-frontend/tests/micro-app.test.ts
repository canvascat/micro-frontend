// @vitest-environment happy-dom

import { beforeEach, expect, test, vi } from "vite-plus/test";
import { MicroApp } from "../src/micro-app.ts";

type LifeCycles = {
  mount: ReturnType<typeof vi.fn>;
  unmount: ReturnType<typeof vi.fn>;
};

type SandboxContainer = {
  instance: { globalThis: Record<string, unknown> };
  mount: ReturnType<typeof vi.fn>;
  unmount: ReturnType<typeof vi.fn>;
};

type TestableMicroApp = {
  sandboxContainer: SandboxContainer;
};

let host: HTMLElement;
let lifecycle: LifeCycles;
let sandboxContainer: SandboxContainer;

function createApp(withLifeCycles = true): MicroApp {
  const app = new MicroApp({ name: "basic", url: "https://child.test/index.html" });
  sandboxContainer = {
    instance: { globalThis: withLifeCycles ? { "micro-app": lifecycle } : {} },
    mount: vi.fn(async () => undefined),
    unmount: vi.fn(async () => undefined),
  };
  (app as unknown as TestableMicroApp).sandboxContainer = sandboxContainer;
  return app;
}

beforeEach(() => {
  host = document.createElement("main");
  document.body.replaceChildren(host);
  lifecycle = {
    mount: vi.fn(async () => undefined),
    unmount: vi.fn(async () => undefined),
  };
});

test("支持同步生命周期", async () => {
  lifecycle.mount.mockImplementationOnce(() => undefined);
  lifecycle.unmount.mockImplementationOnce(() => undefined);
  const app = createApp();
  await app.mount(host);
  await app.unmount();
  expect(lifecycle.mount).toHaveBeenCalledOnce();
  expect(lifecycle.unmount).toHaveBeenCalledOnce();
});

test("等待异步 mount 完成后再结束挂载", async () => {
  let resolveMount!: () => void;
  lifecycle.mount.mockReturnValueOnce(new Promise<void>((resolve) => (resolveMount = resolve)));
  const app = createApp();
  let completed = false;
  const mounting = Promise.resolve(app.mount(host)).then(() => {
    completed = true;
  });
  await Promise.resolve();
  expect(lifecycle.mount).toHaveBeenCalledOnce();
  expect(completed).toBe(false);
  resolveMount();
  await expect(mounting).resolves.toBeUndefined();
});

test("子应用 unmount 失败时仍清理沙箱和宿主节点", async () => {
  lifecycle.unmount.mockImplementationOnce(() => {
    throw new Error("卸载失败");
  });
  const app = createApp();
  await app.mount(host);
  await expect(Promise.resolve().then(() => app.unmount())).rejects.toThrow("卸载失败");
  expect(sandboxContainer.unmount).toHaveBeenCalledOnce();
  expect(host.querySelector("shadow-root")).toBeNull();
});

test("沙箱 unmount 失败时仍移除宿主节点并传播清理错误", async () => {
  const cleanupError = new Error("沙箱清理失败");
  const app = createApp();
  sandboxContainer.unmount.mockRejectedValueOnce(cleanupError);
  await app.mount(host);
  await expect(app.unmount()).rejects.toBe(cleanupError);
  expect(host.querySelector("shadow-root")).toBeNull();
});

test("缺少生命周期时记录明确错误并降级为空操作", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const app = createApp(false);
  await expect(Promise.resolve(app.mount(host))).resolves.toBeUndefined();
  expect(consoleError).toHaveBeenCalledWith("子应用缺少 mount() 或 unmount() 生命周期");
});
