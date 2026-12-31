// @vitest-environment happy-dom

import { beforeEach, expect, test, vi } from "vite-plus/test";

const singleSpaMock = vi.hoisted(() => {
  const applications: Array<{
    name: string;
    app: () => Promise<{
      bootstrap: () => Promise<void>;
      mount: () => void | Promise<void>;
      unmount: () => void | Promise<void>;
      unload: () => void | Promise<void>;
    }>;
  }> = [];
  return {
    applications,
    getAppNames: vi.fn(() => applications.map(({ name }) => name)),
    registerApplication: vi.fn((application: (typeof applications)[number]) => {
      applications.push(application);
    }),
    unregisterApplication: vi.fn(async () => undefined),
    start: vi.fn(),
  };
});

const microAppMock = vi.hoisted(() => ({
  load: vi.fn(async () => undefined),
  mount: vi.fn(async () => undefined),
  unmount: vi.fn(async () => undefined),
  unload: vi.fn(async () => undefined),
}));

vi.mock("single-spa", () => singleSpaMock);
vi.mock("../src/micro-app.ts", () => ({
  MicroApp: class {
    load = microAppMock.load;
    mount = microAppMock.mount;
    unmount = microAppMock.unmount;
    unload = microAppMock.unload;
  },
}));

import { MicroFrontend } from "../src/micro-frontend.ts";

const config = {
  name: "basic",
  route: "#/app/basic",
  url: "https://child.test/index.html",
};

beforeEach(() => {
  singleSpaMock.applications.length = 0;
  vi.clearAllMocks();
  document.body.innerHTML = '<main id="container"></main>';
});

test("相同名称只注册一次", () => {
  const runtime = new MicroFrontend("#container");
  runtime.registerApp(config);
  runtime.registerApp(config);
  expect(singleSpaMock.registerApplication).toHaveBeenCalledOnce();
});

test("start 多次调用只启动一次 single-spa", () => {
  const runtime = new MicroFrontend("#container");
  runtime.start();
  runtime.start();
  expect(singleSpaMock.start).toHaveBeenCalledOnce();
});

test("加载失败时复位 loading、通知 error 并重新抛错", async () => {
  const failure = new Error("加载失败");
  microAppMock.load.mockRejectedValueOnce(failure);
  const loading = vi.fn();
  const error = vi.fn();
  const runtime = new MicroFrontend("#container");
  runtime.registerApp({
    name: "basic",
    route: "#/app/basic",
    url: "https://child.test/index.html",
    loading,
    error,
  });

  await expect(singleSpaMock.applications[0].app()).rejects.toBe(failure);
  expect(loading.mock.calls).toEqual([[true], [false]]);
  expect(error).toHaveBeenCalledWith(failure);
});

test("挂载时找不到容器会报告选择器", async () => {
  const runtime = new MicroFrontend("#missing");
  runtime.registerApp(config);
  const lifeCycles = await singleSpaMock.applications[0].app();
  expect(() => lifeCycles.mount()).toThrow("未找到子应用容器: #missing");
});

test("single-spa 生命周期暴露 unload 并转发到 microApp.unload", async () => {
  const runtime = new MicroFrontend("#container");
  runtime.registerApp(config);
  const lifeCycles = await singleSpaMock.applications[0].app();
  await lifeCycles.unload();
  expect(microAppMock.unload).toHaveBeenCalledOnce();
});
