// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

type RuntimeConfig = {
  loading: (show: boolean) => void;
  error: (error: unknown) => void;
};

type EventHandler = (event?: unknown) => void;

const runtimeMocks = vi.hoisted(() => ({
  publishEvent: vi.fn(),
  registerApp: vi.fn(),
  setGlobalData: vi.fn(),
  start: vi.fn(),
  subscribers: new Map<string, EventHandler>(),
}));

vi.mock("lucide", () => ({
  BookOpen: {},
  Boxes: {},
  Database: {},
  Home: {},
  Save: {},
  Send: {},
  createIcons: vi.fn(),
}));

vi.mock("micro-frontend", () => ({
  MicroFrontend: class {
    registerApp(config: RuntimeConfig): void {
      runtimeMocks.registerApp(config);
    }

    start(): void {
      runtimeMocks.start();
    }
  },
  publishEvent: runtimeMocks.publishEvent,
  setGlobalData: runtimeMocks.setGlobalData,
  subscribeEvent: vi.fn((topic: string, handler: EventHandler) => {
    runtimeMocks.subscribers.set(topic, handler);
    return vi.fn();
  }),
}));

function submit(selector: string): void {
  const form = document.querySelector<HTMLFormElement>(selector);
  if (!form) throw new Error(`测试表单不存在: ${selector}`);
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

function input(selector: string): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>(selector);
  if (!element) throw new Error(`测试输入框不存在: ${selector}`);
  return element;
}

function subscriber(topic: string): EventHandler {
  const handler = runtimeMocks.subscribers.get(topic);
  if (!handler) throw new Error(`测试订阅不存在: ${topic}`);
  return handler;
}

function currentRoutes(): string[] {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>("[aria-current='page']"), (link) =>
    String(link.dataset.route),
  );
}

describe("host-basic 交互", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T08:00:00.000Z"));
    runtimeMocks.subscribers.clear();
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState(null, "", "/");
    await import("../src/main.ts");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("加载错误不被结束回调覆盖，并在下一次加载时清除", () => {
    const config = runtimeMocks.registerApp.mock.calls[0]?.[0] as RuntimeConfig;

    config.error(new Error("子应用不可用"));
    config.loading(false);

    expect(document.querySelector("#runtime-status")?.textContent).toBe("加载失败");
    expect(document.querySelector("#child-status")?.textContent).toBe("加载失败");
    const banner = document.querySelector<HTMLElement>("#runtime-error");
    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toBe("子应用不可用");

    config.loading(true);

    expect(document.querySelector("#runtime-status")?.textContent).toBe("加载中");
    expect(document.querySelector("#child-status")?.textContent).toBe("加载中");
    expect(banner?.hidden).toBe(true);
    expect(banner?.textContent).toBe("");
  });

  test("生命周期事件同步挂载和卸载状态", () => {
    const lifecycle = subscriber("demo.lifecycle");

    lifecycle({ state: "mounted" });
    expect(document.querySelector("#runtime-status")?.textContent).toBe("已挂载");
    expect(document.querySelector("#child-status")?.textContent).toBe("已挂载");

    lifecycle({ state: "unmounted" });
    expect(document.querySelector("#runtime-status")?.textContent).toBe("已卸载");
    expect(document.querySelector("#child-status")?.textContent).toBe("已卸载");
  });

  test("History 切换时仅当前导航项标记为 page", () => {
    expect(currentRoutes()).toEqual(["home"]);

    window.history.pushState(null, "", "/app/basic");
    window.dispatchEvent(new Event("popstate"));
    expect(currentRoutes()).toEqual(["basic"]);

    window.history.pushState(null, "", "/app/react");
    window.dispatchEvent(new Event("popstate"));
    expect(currentRoutes()).toEqual(["react"]);

    window.history.pushState(null, "", "/app/vue");
    window.dispatchEvent(new Event("popstate"));
    expect(currentRoutes()).toEqual(["vue"]);

    window.history.pushState(null, "", "/");
    window.dispatchEvent(new Event("popstate"));
    expect(currentRoutes()).toEqual(["home"]);
  });

  test("保存共享资料时更新全局数据并通知子应用", () => {
    input("#profile-name").value = "  许言  ";
    input("#profile-role").value = "  可靠性工程师  ";

    submit("#profile-form");

    expect(runtimeMocks.setGlobalData).toHaveBeenLastCalledWith("demo.profile", {
      name: "许言",
      role: "可靠性工程师",
    });
    expect(runtimeMocks.publishEvent).toHaveBeenCalledWith("demo.host-message", {
      text: "共享资料已更新：许言 / 可靠性工程师",
      sentAt: "2026-07-13T08:00:00.000Z",
    });
  });

  test("提交手动消息时向子应用发布去除首尾空白的载荷", () => {
    input("#host-message-input").value = "  发布窗口已确认  ";

    submit("#message-form");

    expect(runtimeMocks.publishEvent).toHaveBeenCalledOnce();
    expect(runtimeMocks.publishEvent).toHaveBeenCalledWith("demo.host-message", {
      text: "发布窗口已确认",
      sentAt: "2026-07-13T08:00:00.000Z",
    });
  });

  test("子应用消息按最新优先保留 20 条并作为纯文本渲染", () => {
    const childMessage = subscriber("demo.child-message");
    const unsafeText = '<img src="x" onerror="alert(1)">第 21 条';

    for (let index = 0; index < 22; index += 1) {
      childMessage({
        text: index === 21 ? unsafeText : `第 ${index} 条`,
        sentAt: new Date(Date.UTC(2026, 6, 13, 8, 0, index)).toISOString(),
      });
    }

    const log = document.querySelector<HTMLOListElement>("#event-log");
    expect(log?.children).toHaveLength(20);
    expect(log?.firstElementChild?.querySelector("span")?.textContent).toBe(unsafeText);
    expect(log?.lastElementChild?.querySelector("span")?.textContent).toBe("第 2 条");
    expect(log?.querySelector("img")).toBeNull();
  });
});
