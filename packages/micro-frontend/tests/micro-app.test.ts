// @vitest-environment happy-dom

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { MicroApp } from "../src/micro-app.ts";
import { Membrane } from "../src/sandbox/core/membrane/index.ts";
import { createSandboxContainer } from "../src/sandbox/core/sandbox/index.ts";

type LifeCycles = {
  mount: ReturnType<typeof vi.fn>;
  unmount: ReturnType<typeof vi.fn>;
};

type SandboxContainer = {
  instance: { globalThis: Record<string, unknown> };
  mount: ReturnType<typeof vi.fn>;
  unmount: ReturnType<typeof vi.fn>;
  unload: ReturnType<typeof vi.fn>;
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
    unload: vi.fn(async () => undefined),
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

afterEach(() => {
  vi.unstubAllGlobals();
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

test("真实沙箱完整跑通 load -> mount -> unmount -> remount -> unmount -> unload", async () => {
  const nativeObserve = Reflect.get(MutationObserver.prototype, "observe") as unknown;
  const nativeCompare = Reflect.get(Node.prototype, "compareDocumentPosition") as unknown;
  const nativeParentNodeDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, "parentNode");

  const getCompartmentKeys = () =>
    Object.keys(window).filter((key) => key.startsWith("__compartment_globalThis__"));
  const beforeCompartmentKeys = getCompartmentKeys();

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://child.test/app/index.html") {
      return new Response(`
        <html><head>
          <style>.first { color: red; }</style>
          <link rel="stylesheet" href="./second.css">
          <style>.third { color: blue; }</style>
        </head><body><div id="root"></div></body></html>
      `);
    }
    if (url === "https://child.test/app/second.css") {
      return new Response(".second { color: green; }");
    }
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);

  const app = new MicroApp({ name: "real-p0", url: "https://child.test/app/index.html" });
  await app.load();

  const shadowRoot = (app as unknown as { shadowRootContainer: HTMLElement }).shadowRootContainer
    .shadowRoot!;
  const styleTexts = Array.from(shadowRoot.querySelectorAll("app-head style")).map((node) =>
    node.textContent?.trim(),
  );
  expect(styleTexts).toEqual([
    ".first { color: red; }",
    ".second { color: green; }",
    ".third { color: blue; }",
  ]);

  const sandbox = (
    app as unknown as { sandboxContainer: ReturnType<typeof createSandboxContainer> }
  ).sandboxContainer.instance;
  const proxyWindow = sandbox.globalThis;
  const windowListener = vi.fn();
  const mountFn = vi.fn();
  const unmountFn = vi.fn();
  (proxyWindow as unknown as Record<string, unknown>)["micro-app"] = {
    mount: mountFn,
    unmount: unmountFn,
  };

  proxyWindow.addEventListener("p0.integration.event", windowListener);

  await app.mount(host);
  expect(mountFn).toHaveBeenCalledTimes(1);

  await app.unmount();
  expect(unmountFn).toHaveBeenCalledTimes(1);

  window.dispatchEvent(new Event("p0.integration.event"));
  expect(windowListener).not.toHaveBeenCalled();
  expect(Reflect.get(MutationObserver.prototype, "observe")).toBe(nativeObserve);
  expect(Reflect.get(Node.prototype, "compareDocumentPosition")).toBe(nativeCompare);
  expect(Object.getOwnPropertyDescriptor(Node.prototype, "parentNode")).toEqual(
    nativeParentNodeDescriptor,
  );

  // 二次挂载与卸载
  await app.mount(host);
  expect(mountFn).toHaveBeenCalledTimes(2);
  proxyWindow.addEventListener("p0.integration.event", windowListener);
  window.dispatchEvent(new Event("p0.integration.event"));
  expect(windowListener).toHaveBeenCalledTimes(1);

  await app.unmount();
  window.dispatchEvent(new Event("p0.integration.event"));
  expect(windowListener).toHaveBeenCalledTimes(1);
  expect(Reflect.get(MutationObserver.prototype, "observe")).toBe(nativeObserve);
  expect(Reflect.get(Node.prototype, "compareDocumentPosition")).toBe(nativeCompare);
  expect(Object.getOwnPropertyDescriptor(Node.prototype, "parentNode")).toEqual(
    nativeParentNodeDescriptor,
  );

  await app.unload();
  expect(getCompartmentKeys()).toEqual(beforeCompartmentKeys);
  expect(() => {
    Reflect.get(proxyWindow, "foo");
  }).toThrow(TypeError);
});

test("Membrane whitelist 在 get trap 中从 incubatorContext 读取且 dispose 撤销 Proxy", () => {
  const incubator = { customShared: "from-host" } as unknown as WindowProxy;
  const membrane = new Membrane(incubator, {}, { whitelist: ["customShared"] });
  membrane.target.customShared = "shadowed";

  expect((membrane.realmContext as unknown as Record<string, unknown>).customShared).toBe(
    "from-host",
  );

  membrane.dispose();
  expect(() => {
    Reflect.get(membrane.realmContext, "customShared");
  }).toThrow(TypeError);
});
