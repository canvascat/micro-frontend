# 微前端运行时拆包实施计划

> **供执行者使用：** 必须按任务逐项使用 `superpowers:subagent-driven-development`（推荐）或 `superpowers:executing-plans`。所有步骤使用复选框跟踪状态。

**目标：** 将 `qt-base` 的微前端运行时提取为无命名空间的独立包 `micro-frontend`，并用 `host-basic` 和 `subapp-basic` 跑通 HTML 入口、Hash 路由、生命周期、数据及事件通信。

**架构：** 采用兼容优先的整体迁移，将 `qt-base/src/micro-frontend` 作为运行时基线，只切断 `qt-base/core` 类型依赖并进行设计规范中批准的可靠性修正。主应用和子应用均使用原生 TypeScript；子应用构建为 `micro-app` UMD/IIFE 全局协议，主应用通过 single-spa 和完整 HTML 地址加载它。

**技术栈：** Vite+ 0.2.2、TypeScript、Vitest、happy-dom、single-spa、es-toolkit、Lucide、原生 HTML/CSS。

## 全局约束

- Node.js 版本必须满足 `>=22.18.0`，包管理器使用 pnpm `11.12.0`，所有操作通过 `vp` 执行。
- 正式包名固定为 `micro-frontend`，根私有包名固定为 `micro-frontend-workspace`。
- 新包不得导入 `qt-base`，直接运行时依赖仅包含 `single-spa` 和 `es-toolkit`。
- 公共 API 只包含 `MicroFrontend`、`MicroAppConfig`、`defineMicroAppLifecycle()`、`setGlobalData()`、`getGlobalData()`、`publishEvent()`、`subscribeEvent()`。
- `MicroApp`、`Sandbox`、加载器、patcher、membrane 和常量保持内部可见。
- 保持完整 HTML 入口、Shadow DOM、`micro-app` 全局对象和 Hash 路由契约。
- 运行时行为修改必须遵循测试驱动开发：先看到测试因目标行为缺失而失败，再写最小实现。
- 用户可见文案、项目文档、计划记录和错误信息尽量使用中文；代码标识符和协议专名保留英文。
- 删除无用模板 `apps/website` 和 `packages/utils`，不得迁移其中的演示代码或素材。

---

## 文件结构

```text
micro-frontend/
  apps/
    host-basic/
      index.html
      package.json
      tsconfig.json
      vite.config.ts
      src/main.ts
      src/style.css
    subapp-basic/
      index.html
      package.json
      tsconfig.json
      vite.config.ts
      src/main.ts
      src/style.css
  packages/
    micro-frontend/
      package.json
      README.md
      tsconfig.json
      vite.config.ts
      src/index.ts
      src/micro-frontend.ts
      src/micro-app.ts
      src/loader/**
      src/sandbox/**
      tests/global-bridge.test.ts
      tests/html-loader.test.ts
      tests/micro-frontend.test.ts
      tests/micro-app.test.ts
      tests/public-api.test.ts
  docs/
    superpowers/specs/2026-07-13-micro-frontend-runtime-design.md
    superpowers/plans/2026-07-13-micro-frontend-runtime.md
  .gitignore
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  README.md
  tsconfig.json
  vite.config.ts
```

运行时 `src/loader/**` 和 `src/sandbox/**` 的内部目录结构与 `qt-base` 的 `v3.4.11` 源码保持一致，便于逐文件对照。

---

### Task 1（任务 1）：整理工作区并建立包骨架

**文件：**

- 删除：`apps/website/**`
- 删除：`packages/utils/**`
- 修改：`.gitignore`
- 修改：`package.json`
- 修改：`pnpm-workspace.yaml`
- 修改：`tsconfig.json`
- 修改：`vite.config.ts`
- 创建：`packages/micro-frontend/package.json`
- 创建：`packages/micro-frontend/tsconfig.json`
- 创建：`packages/micro-frontend/vite.config.ts`

**接口：**

- 输入：现有 Vite+ monorepo 配置。
- 输出：可安装、可检查、能发现 `micro-frontend` 包的干净工作区；此任务不创建运行时代码。

- [ ] **步骤 1：删除模板并补齐忽略规则**

  删除 `apps/website` 和 `packages/utils`。在 `.gitignore` 中增加：

  ```gitignore
  .pnpm-store/
  .vite-task/
  coverage/
  ```

- [ ] **步骤 2：更新根包配置**

  将根 `package.json` 的名称改为 `micro-frontend-workspace`，保留 `private: true`，脚本改为：

  ```json
  {
    "scripts": {
      "ready": "vp check && vp run -r test && vp run -r build",
      "dev": "vp run micro-frontend#build && vp run -F ./apps/* --parallel dev",
      "prepare": "vp config"
    }
  }
  ```

  在 `pnpm-workspace.yaml` 的 catalog 中保留现有 Vite+ 条目，并增加统一的 TypeScript 与 Node 类型版本：

  ```yaml
  catalog:
    "@types/node": ^26
    typescript: ^6
    vite: npm:@voidzero-dev/vite-plus-core@0.2.2
    vite-plus: 0.2.2
  ```

- [ ] **步骤 3：创建运行时包配置**

  `packages/micro-frontend/package.json` 使用以下关键字段：

  ```json
  {
    "name": "micro-frontend",
    "version": "0.1.0",
    "type": "module",
    "files": ["dist"],
    "exports": {
      ".": {
        "types": "./dist/index.d.ts",
        "import": "./dist/index.mjs"
      },
      "./package.json": "./package.json"
    },
    "scripts": {
      "build": "vp pack",
      "dev": "vp pack --watch",
      "test": "vp test",
      "check": "vp check",
      "prepublishOnly": "vp run build"
    },
    "dependencies": {
      "es-toolkit": "^1.49.0",
      "single-spa": "^5.9.4"
    },
    "devDependencies": {
      "@types/node": "catalog:",
      "typescript": "catalog:",
      "vite": "catalog:",
      "vite-plus": "catalog:"
    }
  }
  ```

  `packages/micro-frontend/vite.config.ts`：

  ```ts
  import { defineConfig } from "vite-plus";

  export default defineConfig({
    pack: {
      dts: true,
      entry: ["src/index.ts"],
      exports: true,
      format: ["esm"],
      sourcemap: true,
    },
    test: {
      environment: "happy-dom",
      include: ["tests/**/*.test.ts"],
    },
    lint: {
      options: { typeAware: true, typeCheck: true },
    },
    fmt: {},
  });
  ```

- [ ] **步骤 4：安装并验证配置基线**

  运行：

  ```powershell
  vp add -D happy-dom --filter micro-frontend
  $env:CI = "true"
  vp install
  vp check
  ```

  预期：安装成功；`vp check` 不再扫描已删除的模板项目，且没有格式、Lint 或类型错误。

- [ ] **步骤 5：提交工作区骨架**

  ```powershell
  git add .gitignore package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.json vite.config.ts AGENTS.md README.md doc apps packages
  git commit -m "chore: 建立微前端工作区骨架"
  ```

---

### Task 2（任务 2）：迁移运行时基线和全局通信桥

**文件：**

- 创建：`packages/micro-frontend/src/**`
- 创建：`packages/micro-frontend/tests/public-api.test.ts`
- 创建：`packages/micro-frontend/tests/global-bridge.test.ts`

**接口：**

- 输入：`qt-base` 标签 `v3.4.11` 下的 `src/micro-frontend/**`。
- 输出：包级公共 API，以及 `defineMicroAppLifecycle()`、`setGlobalData<T>()`、`getGlobalData<T>()`、`publishEvent<T>()`、`subscribeEvent<T>()`。

- [ ] **步骤 1：先写公共 API 和通信桥测试**

  `tests/public-api.test.ts`：

  ```ts
  import { expect, test } from "vite-plus/test";
  import * as runtime from "../src/index.ts";

  test("只暴露批准的公共 API", () => {
    expect(Object.keys(runtime).sort()).toEqual([
      "MicroFrontend",
      "defineMicroAppLifecycle",
      "getGlobalData",
      "publishEvent",
      "setGlobalData",
      "subscribeEvent",
    ]);
    expect("Sandbox" in runtime).toBe(false);
  });
  ```

  `tests/global-bridge.test.ts`：

  ```ts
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
  ```

- [ ] **步骤 2：运行测试并确认红灯**

  运行：

  ```powershell
  vp test run packages/micro-frontend/tests/public-api.test.ts packages/micro-frontend/tests/global-bridge.test.ts
  ```

  预期：测试因 `packages/micro-frontend/src/index.ts` 不存在而失败。

- [ ] **步骤 3：机械迁移现有源码并切断越界依赖**

  将 `../qt-base/src/micro-frontend/**` 原目录结构迁移到 `packages/micro-frontend/src/**`。迁移过程只做以下基线改动：

  1. `src/index.ts` 不再导出 `Sandbox`。
  2. `src/sandbox/global/event.ts` 内联类型：

     ```ts
     export type EventHandler<T> = (event?: T) => void;
     ```

  3. `src/sandbox/global/data.ts` 改成泛型返回值：

     ```ts
     export const setGlobalData = <T>(key: string, value: T) => {
       const globalData: Record<string, unknown> = nativeWindow[globalDataKey] ?? {};
       globalData[key] = value;
       nativeWindow[globalDataKey] = globalData;
     };

     export const getGlobalData = <T = unknown>(key: string): T | undefined => {
       const globalData: Record<string, unknown> = nativeWindow[globalDataKey] ?? {};
       return globalData[key] as T | undefined;
     };
     ```

  4. 统一迁移文件的格式，不做与设计无关的重构。

- [ ] **步骤 4：运行测试、检查越界依赖并构建**

  ```powershell
  vp test run packages/micro-frontend/tests/public-api.test.ts packages/micro-frontend/tests/global-bridge.test.ts
  rg -n "qt-base|@qt/base|\.\./\.\./\.\./core" packages/micro-frontend/src
  vp run micro-frontend#build
  ```

  预期：2 个测试文件通过；`rg` 无匹配；生成 `dist/index.mjs` 和 `dist/index.d.ts`。

- [ ] **步骤 5：提交运行时基线**

  ```powershell
  git add packages/micro-frontend
  git commit -m "feat: 迁移微前端运行时基线"
  ```

---

### Task 3（任务 3）：修正 HTML 入口和资源加载错误

**文件：**

- 创建：`packages/micro-frontend/src/loader/fetch-text.ts`
- 修改：`packages/micro-frontend/src/loader/html-loader.ts`
- 创建：`packages/micro-frontend/tests/html-loader.test.ts`

**接口：**

- 输入：子应用完整 HTML URL。
- 输出：`loadHtml(url)` 返回 `{ appRoot, styles, links, scripts }`；所有非成功 HTTP 响应抛出包含资源种类、状态码和 URL 的错误。

- [ ] **步骤 1：写资源解析和 HTTP 失败测试**

  ```ts
  import { afterEach, expect, test, vi } from "vite-plus/test";
  import { loadHtml } from "../src/loader/html-loader.ts";

  afterEach(() => vi.unstubAllGlobals());

  test("解析内联资源并按子应用地址解析相对资源", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://child.test/app/index.html") {
        return new Response(`
          <html><head>
            <style>.hero{background:url('./inline.png')}</style>
            <link rel="stylesheet" href="./assets/app.css">
          </head><body><main id="child"></main><script src="./assets/app.js"></script></body></html>
        `);
      }
      if (url === "https://child.test/app/assets/app.css") {
        return new Response(".logo{background:url('../logo.svg')}");
      }
      if (url === "https://child.test/app/assets/app.js") {
        return new Response("window.loaded = true;");
      }
      return new Response("不存在", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadHtml("https://child.test/app/index.html");
    expect(result.styles[0].code).toContain("https://child.test/app/inline.png");
    expect(result.links[0].code).toContain("https://child.test/app/logo.svg");
    expect(result.scripts[0].url).toBe("https://child.test/app/assets/app.js");
    expect(result.appRoot.querySelector("#child")).not.toBeNull();
  });

  test("HTML 请求失败时报告状态码和 URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("不存在", { status: 404 })),
    );
    await expect(loadHtml("https://child.test/missing/index.html")).rejects.toThrow(
      "HTML 加载失败 (404): https://child.test/missing/index.html",
    );
  });
  ```

- [ ] **步骤 2：运行测试并确认第二个测试失败**

  ```powershell
  vp test run packages/micro-frontend/tests/html-loader.test.ts
  ```

  预期：相对路径测试通过或接近通过；404 测试失败，因为现有实现把响应正文当作成功 HTML。

- [ ] **步骤 3：实现统一文本资源请求函数**

  `src/loader/fetch-text.ts`：

  ```ts
  export async function fetchText(
    url: string,
    resource: "HTML" | "样式表" | "脚本",
    init?: RequestInit,
  ): Promise<string> {
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      throw new Error(`${resource} 加载失败: ${url}`, { cause: error });
    }
    if (!response.ok) {
      throw new Error(`${resource} 加载失败 (${response.status}): ${url}`);
    }
    return response.text();
  }
  ```

  在 `html-loader.ts` 中让 HTML 使用 `{ cache: "no-store" }`，link 使用“样式表”，script 使用“脚本”，三处都调用 `fetchText()`。保留现有 DOM 模板和 CSS URL 重写逻辑。

- [ ] **步骤 4：运行加载器测试和运行时构建**

  ```powershell
  vp test run packages/micro-frontend/tests/html-loader.test.ts
  vp run micro-frontend#build
  ```

  预期：加载器测试全部通过，运行时包构建成功。

- [ ] **步骤 5：提交加载器修正**

  ```powershell
  git add packages/micro-frontend/src/loader packages/micro-frontend/tests/html-loader.test.ts
  git commit -m "fix: 完善子应用资源加载错误"
  ```

---

### Task 4（任务 4）：让 single-spa 调度正确收敛状态

**文件：**

- 修改：`packages/micro-frontend/src/micro-frontend.ts`
- 修改：`packages/micro-frontend/src/micro-app.ts`
- 创建：`packages/micro-frontend/tests/micro-frontend.test.ts`

**接口：**

- 输入：`MicroAppConfig`，新增 `error?: (error: unknown) => void`。
- 输出：加载期间调用 `loading(true)`，无论结果如何最终调用 `loading(false)`；失败时调用 `error(error)` 后重新抛错。

- [ ] **步骤 1：用模块替身写调度测试**

  测试通过 `vi.mock("single-spa")` 捕获 `registerApplication()` 参数，通过 `vi.mock("../src/micro-app.ts")` 控制 `load()`、`mount()`、`unmount()`：

  ```ts
  import { beforeEach, expect, test, vi } from "vite-plus/test";

  const singleSpaMock = vi.hoisted(() => {
    const applications: Array<{
      name: string;
      app: () => Promise<{
        bootstrap: () => Promise<void>;
        mount: () => void | Promise<void>;
        unmount: () => void | Promise<void>;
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
  }));

  vi.mock("single-spa", () => singleSpaMock);
  vi.mock("../src/micro-app.ts", () => ({
    MicroApp: class {
      load = microAppMock.load;
      mount = microAppMock.mount;
      unmount = microAppMock.unmount;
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
  ```

- [ ] **步骤 2：运行测试并确认失败原因**

  ```powershell
  vp test run packages/micro-frontend/tests/micro-frontend.test.ts
  ```

  预期：错误回调字段和 `finally` 行为缺失导致测试失败。

- [ ] **步骤 3：实现最小调度修正**

  `MicroAppConfig` 增加：

  ```ts
  error?: (error: unknown) => void;
  ```

  `loadApp()` 使用以下控制流：

  ```ts
  appConfig.loading?.(true);
  try {
    await microApp.load();
    return {
      bootstrap: () => Promise.resolve(),
      mount: () => microApp.mount(this.getAppContainer()),
      unmount: () => microApp.unmount(),
    };
  } catch (error) {
    appConfig.error?.(error);
    throw error;
  } finally {
    appConfig.loading?.(false);
  }
  ```

  容器错误改为中文且包含选择器：`未找到子应用容器: ${selector}`。

- [ ] **步骤 4：运行调度测试和全部运行时测试**

  ```powershell
  vp test run packages/micro-frontend/tests/micro-frontend.test.ts
  vp run micro-frontend#test
  ```

  预期：调度测试与此前通信、加载器测试全部通过。

- [ ] **步骤 5：提交调度修正**

  ```powershell
  git add packages/micro-frontend/src/micro-frontend.ts packages/micro-frontend/src/micro-app.ts packages/micro-frontend/tests/micro-frontend.test.ts
  git commit -m "fix: 收敛子应用加载状态"
  ```

---

### Task 5（任务 5）：等待生命周期并保证卸载清理

**文件：**

- 修改：`packages/micro-frontend/src/micro-app.ts`
- 创建：`packages/micro-frontend/tests/micro-app.test.ts`

**接口：**

- 输入：`MicroAppLifecycle.mount/unmount` 可返回 `void | Promise<void>`。
- 输出：`MicroApp.mount()` 和 `MicroApp.unmount()` 均返回 `Promise<void>`，卸载失败时仍执行沙箱清理和 DOM 移除。

- [ ] **步骤 1：写同步、异步和清理测试**

  直接替换实例内部的沙箱容器，保留真实 `MicroApp.mount()` 和 `MicroApp.unmount()` 行为：

  ```ts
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
    expect(lifecycle.mount).toHaveBeenCalledOnce();
    await Promise.resolve();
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

  test("缺少生命周期时记录明确错误并降级为空操作", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = createApp(false);
    await expect(Promise.resolve(app.mount(host))).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith("子应用缺少 mount() 或 unmount() 生命周期");
  });
  ```

- [ ] **步骤 2：运行测试并确认异步行为失败**

  ```powershell
  vp test run packages/micro-frontend/tests/micro-app.test.ts
  ```

  预期：现有 `mount()`/`unmount()` 不等待 Promise，且异常时不能保证清理，因此测试失败。

- [ ] **步骤 3：实现异步生命周期和 finally 清理**

  ```ts
  export interface MicroAppLifecycle {
    mount: () => void | Promise<void>;
    unmount: () => void | Promise<void>;
  }

  async mount(container: HTMLElement): Promise<void> {
    container.appendChild(this.shadowRootContainer);
    const shadowRoot = this.shadowRootContainer.shadowRoot as unknown as HTMLElement;
    await this.sandboxContainer.mount(shadowRoot);
    await this.getLifeCycles().mount();
  }

  async unmount(): Promise<void> {
    try {
      await this.getLifeCycles().unmount();
    } finally {
      await this.sandboxContainer.unmount();
      this.shadowRootContainer.remove();
    }
  }
  ```

  将原 `getLifeCircles` 统一命名为 `getLifeCycles`，错误文案改为“子应用缺少 mount() 或 unmount() 生命周期”。

- [ ] **步骤 4：运行全部运行时测试、检查和构建**

  ```powershell
  vp run micro-frontend#test
  vp run micro-frontend#check
  vp run micro-frontend#build
  ```

  预期：运行时全部测试通过，检查和打包无错误。

- [ ] **步骤 5：提交生命周期修正**

  ```powershell
  git add packages/micro-frontend/src/micro-app.ts packages/micro-frontend/tests/micro-app.test.ts
  git commit -m "fix: 等待并清理子应用生命周期"
  ```

---

### Task 6（任务 6）：实现 `subapp-basic`

**文件：**

- 创建：`apps/subapp-basic/package.json`
- 创建：`apps/subapp-basic/tsconfig.json`
- 创建：`apps/subapp-basic/vite.config.ts`
- 创建：`apps/subapp-basic/index.html`
- 创建：`apps/subapp-basic/src/main.ts`
- 创建：`apps/subapp-basic/src/style.css`

**接口：**

- 输入：共享数据键 `demo.profile`，主应用事件 `demo.host-message`。
- 输出：通过 `defineMicroAppLifecycle({ mount, unmount })` 注册生命周期；子应用事件 `demo.child-message` 和 `demo.lifecycle`。

- [ ] **步骤 1：先定义可构建契约并确认缺失失败**

  创建 `package.json` 后先运行构建。关键配置：

  ```json
  {
    "name": "subapp-basic",
    "private": true,
    "type": "module",
    "scripts": {
      "dev": "vp dev",
      "build": "tsc --noEmit && vp build",
      "check": "vp check"
    },
    "dependencies": {
      "micro-frontend": "workspace:*"
    },
    "devDependencies": {
      "typescript": "catalog:",
      "vite": "catalog:",
      "vite-plus": "catalog:"
    }
  }
  ```

  运行：

  ```powershell
  vp add lucide --filter subapp-basic
  vp run subapp-basic#build
  ```

  预期：Lucide 的当前兼容版本写入 `package.json` 和锁文件；构建因 `index.html` 和 `src/main.ts` 尚不存在而失败。

- [ ] **步骤 2：配置固定端口和 IIFE 构建**

  `vite.config.ts`：

  ```ts
  import { defineConfig } from "vite-plus";

  export default defineConfig({
    server: { port: 5174, strictPort: true, cors: true },
    build: {
      target: "es2018",
      cssCodeSplit: false,
      rollupOptions: {
        output: {
          format: "iife",
          inlineDynamicImports: true,
          entryFileNames: "assets/micro-app.js",
          assetFileNames: "assets/[name][extname]",
        },
      },
    },
  });
  ```

  `index.html` 的 body 只保留稳定挂载点：

  ```html
  <main id="subapp-root" aria-live="polite"></main>
  <script type="module" src="/src/main.ts"></script>
  ```

- [ ] **步骤 3：实现生命周期、通信和本地状态**

  `src/main.ts` 定义：

  ```ts
  import { createIcons, Minus, Plus, Send } from "lucide";
  import {
    defineMicroAppLifecycle,
    getGlobalData,
    publishEvent,
    subscribeEvent,
  } from "micro-frontend";
  import "./style.css";

  type Profile = { name: string; role: string };
  type Message = { text: string; sentAt: string };

  let count = 0;
  let unsubscribeHostMessage: (() => void) | undefined;
  const disposers: Array<() => void> = [];

  function escapeHtml(value: string): string {
    const node = document.createElement("span");
    node.textContent = value;
    return node.innerHTML;
  }

  function listen(selector: string, handler: () => void): void {
    const element = document.querySelector<HTMLButtonElement>(selector);
    if (!element) throw new Error(`子应用操作控件不存在: ${selector}`);
    element.addEventListener("click", handler);
    disposers.push(() => element.removeEventListener("click", handler));
  }

  function updateCounter(): void {
    const output = document.querySelector<HTMLOutputElement>("#counter-value");
    if (output) output.value = String(count);
  }

  function render(): void {
    const root = document.querySelector<HTMLElement>("#subapp-root");
    if (!root) throw new Error("子应用挂载点不存在: #subapp-root");
    const profile = getGlobalData<Profile>("demo.profile");
    root.innerHTML = `
      <section class="subapp-shell" aria-labelledby="subapp-title">
        <header class="subapp-header">
          <div>
            <p class="eyebrow">SUBAPP BASIC</p>
            <h2 id="subapp-title">账户工作台</h2>
          </div>
          <span class="status"><span aria-hidden="true"></span>已挂载</span>
        </header>
        <dl class="profile-grid">
          <div><dt>姓名</dt><dd>${escapeHtml(profile?.name ?? "未设置")}</dd></div>
          <div><dt>角色</dt><dd>${escapeHtml(profile?.role ?? "未设置")}</dd></div>
        </dl>
        <section class="message-panel" aria-labelledby="message-title">
          <h3 id="message-title">主应用消息</h3>
          <output id="host-message">尚未收到消息</output>
        </section>
        <footer class="subapp-actions">
          <div class="counter" aria-label="本地计数器">
            <button id="decrement" class="icon-button" type="button" aria-label="减少计数">
              <i data-lucide="minus"></i>
            </button>
            <output id="counter-value">${count}</output>
            <button id="increment" class="icon-button" type="button" aria-label="增加计数">
              <i data-lucide="plus"></i>
            </button>
          </div>
          <button id="notify-host" class="primary-button" type="button">
            <i data-lucide="send"></i><span>通知主应用</span>
          </button>
        </footer>
      </section>
    `;
    createIcons({ icons: { Minus, Plus, Send }, attrs: { "aria-hidden": "true" } });
    listen("#decrement", () => {
      count -= 1;
      updateCounter();
    });
    listen("#increment", () => {
      count += 1;
      updateCounter();
    });
    listen("#notify-host", () => {
      publishEvent<Message>("demo.child-message", {
        text: `子应用当前计数为 ${count}`,
        sentAt: new Date().toISOString(),
      });
    });
  }

  async function mount(): Promise<void> {
    unsubscribeHostMessage?.();
    disposers.splice(0).forEach((dispose) => dispose());
    render();
    unsubscribeHostMessage = subscribeEvent<Message>("demo.host-message", (message) => {
      const output = document.querySelector("#host-message");
      if (output) output.textContent = message?.text ?? "";
    });
    publishEvent("demo.lifecycle", { state: "mounted" });
  }

  async function unmount(): Promise<void> {
    unsubscribeHostMessage?.();
    unsubscribeHostMessage = undefined;
    disposers.splice(0).forEach((dispose) => dispose());
    document.querySelector("#subapp-root")?.replaceChildren();
    publishEvent("demo.lifecycle", { state: "unmounted" });
  }

  defineMicroAppLifecycle({ mount, unmount });
  ```

- [ ] **步骤 4：完成样式并验证构建产物契约**

  样式采用白色内容面、深色正文、青绿色状态强调和珊瑚色主要操作；卡片圆角不超过 8px，移动端单列，所有图标按钮保持 `40px × 40px`。

  ```powershell
  vp run subapp-basic#build
  rg -n "micro-app" apps/subapp-basic/dist/assets/micro-app.js
  rg -n "assets/micro-app.js" apps/subapp-basic/dist/index.html
  ```

  预期：构建成功；脚本包含 `micro-app`；HTML 引用生成的经典 IIFE 内容入口。

- [ ] **步骤 5：提交基础子应用**

  ```powershell
  git add apps/subapp-basic pnpm-lock.yaml
  git commit -m "feat: 添加基础微前端子应用"
  ```

---

### Task 7（任务 7）：实现 `host-basic`

**文件：**

- 创建：`apps/host-basic/package.json`
- 创建：`apps/host-basic/tsconfig.json`
- 创建：`apps/host-basic/vite.config.ts`
- 创建：`apps/host-basic/index.html`
- 创建：`apps/host-basic/src/main.ts`
- 创建：`apps/host-basic/src/style.css`

**接口：**

- 输入：`VITE_SUBAPP_URL`，默认 `http://localhost:5174/`。
- 输出：Hash 路由导航、共享资料编辑器、主到子事件按钮、子到主事件日志、加载和错误状态、`.micro-app-container`。

- [ ] **步骤 1：创建应用配置并确认空应用构建失败**

  `package.json`：

  ```json
  {
    "name": "host-basic",
    "private": true,
    "type": "module",
    "scripts": {
      "dev": "vp dev",
      "build": "tsc --noEmit && vp build",
      "check": "vp check"
    },
    "dependencies": {
      "micro-frontend": "workspace:*"
    },
    "devDependencies": {
      "typescript": "catalog:",
      "vite": "catalog:",
      "vite-plus": "catalog:"
    }
  }
  ```

  运行：

  ```powershell
  vp add lucide --filter host-basic
  vp run host-basic#build
  ```

  预期：Lucide 的当前兼容版本写入 `package.json` 和锁文件；构建因入口文件尚不存在而失败。

- [ ] **步骤 2：配置固定端口和页面骨架**

  `vite.config.ts` 使用 `server: { port: 5173, strictPort: true }`。`index.html` 只包含 `#app` 和 `/src/main.ts` 模块入口。

  `src/main.ts` 使用以下页面骨架和状态函数：

  ```ts
  import { Boxes, Database, Home, Save, Send, createIcons } from "lucide";
  import { MicroFrontend, publishEvent, setGlobalData, subscribeEvent } from "micro-frontend";
  import "./style.css";

  type Profile = { name: string; role: string };
  type Message = { text: string; sentAt: string };

  const app = document.querySelector<HTMLElement>("#app");
  if (!app) throw new Error("主应用挂载点不存在: #app");

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand"><i data-lucide="boxes"></i><span>微前端运行时验证台</span></div>
        <div class="runtime-status"><span aria-hidden="true"></span><strong id="runtime-status">等待路由</strong></div>
      </header>
      <aside class="sidebar" aria-label="主导航">
        <a href="#/" data-route="home"><i data-lucide="home"></i><span>主应用首页</span></a>
        <a href="#/app/basic" data-route="subapp"><i data-lucide="boxes"></i><span>基础子应用</span></a>
      </aside>
      <main class="workspace">
        <section class="control-band" aria-labelledby="controls-title">
          <div class="section-heading"><p>HOST BASIC</p><h1 id="controls-title">运行控制</h1></div>
          <div class="control-grid">
            <form id="profile-form" class="control-group">
              <h2><i data-lucide="database"></i>共享资料</h2>
              <label>姓名<input id="profile-name" value="林川" autocomplete="name"></label>
              <label>角色<input id="profile-role" value="平台工程师"></label>
              <button class="secondary-button" type="submit"><i data-lucide="save"></i>保存资料</button>
            </form>
            <form id="message-form" class="control-group">
              <h2><i data-lucide="send"></i>主应用事件</h2>
              <label>消息<input id="host-message-input" value="主应用状态已更新"></label>
              <button class="primary-button" type="submit"><i data-lucide="send"></i>发送到子应用</button>
            </form>
          </div>
        </section>
        <section class="app-stage" aria-labelledby="stage-title">
          <header><div><p>CHILD RUNTIME</p><h2 id="stage-title">子应用舞台</h2></div><span id="child-status">未挂载</span></header>
          <div id="runtime-error" class="error-banner" role="alert" hidden></div>
          <div class="micro-app-container"></div>
        </section>
        <section class="event-band" aria-labelledby="events-title">
          <header><p>EVENT STREAM</p><h2 id="events-title">事件日志</h2></header>
          <ol id="event-log" aria-live="polite"></ol>
        </section>
      </main>
    </div>
  `;

  createIcons({
    icons: { Boxes, Database, Home, Save, Send },
    attrs: { "aria-hidden": "true" },
  });

  let hasRuntimeError = false;

  function setStatus(value: string): void {
    const runtimeStatus = document.querySelector("#runtime-status");
    const childStatus = document.querySelector("#child-status");
    if (runtimeStatus) runtimeStatus.textContent = value;
    if (childStatus) childStatus.textContent = value;
  }

  function showError(message: string): void {
    hasRuntimeError = true;
    setStatus("加载失败");
    const banner = document.querySelector<HTMLElement>("#runtime-error");
    if (banner) {
      banner.hidden = false;
      banner.textContent = message;
    }
  }

  function clearError(): void {
    hasRuntimeError = false;
    const banner = document.querySelector<HTMLElement>("#runtime-error");
    if (banner) {
      banner.hidden = true;
      banner.textContent = "";
    }
  }

  function appendEvent(source: string, text: string, sentAt = new Date().toISOString()): void {
    const log = document.querySelector<HTMLOListElement>("#event-log");
    if (!log) return;
    const item = document.createElement("li");
    const title = document.createElement("strong");
    const content = document.createElement("span");
    const time = document.createElement("time");
    title.textContent = source;
    content.textContent = text;
    time.dateTime = sentAt;
    time.textContent = new Date(sentAt).toLocaleTimeString("zh-CN", { hour12: false });
    item.append(title, content, time);
    log.prepend(item);
    while (log.children.length > 20) log.lastElementChild?.remove();
  }
  ```

- [ ] **步骤 3：接入运行时和双向通信**

  在同一文件中追加以下运行时和表单逻辑：

  ```ts
  const runtime = new MicroFrontend(".micro-app-container");
  const subappUrl = import.meta.env.VITE_SUBAPP_URL ?? "http://localhost:5174/";

  const initialProfile: Profile = { name: "林川", role: "平台工程师" };
  setGlobalData("demo.profile", initialProfile);

  subscribeEvent<{ state: "mounted" | "unmounted" }>("demo.lifecycle", (event) => {
    setStatus(event?.state === "mounted" ? "已挂载" : "已卸载");
  });

  subscribeEvent<{ text: string; sentAt: string }>("demo.child-message", (event) => {
    appendEvent("子应用", event?.text ?? "", event?.sentAt);
  });

  runtime.registerApp({
    name: "subapp-basic",
    route: (location) => location.hash.startsWith("#/app/basic"),
    url: subappUrl,
    loading: (show) => {
      if (show) {
        clearError();
        setStatus("加载中");
      } else if (!hasRuntimeError) {
        setStatus("等待挂载");
      }
    },
    error: (error) => showError(error instanceof Error ? error.message : String(error)),
  });
  runtime.start();

  document.querySelector<HTMLFormElement>("#profile-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = document.querySelector<HTMLInputElement>("#profile-name")?.value.trim() ?? "";
    const role = document.querySelector<HTMLInputElement>("#profile-role")?.value.trim() ?? "";
    const profile: Profile = { name, role };
    setGlobalData("demo.profile", profile);
    const message: Message = {
      text: `共享资料已更新：${name} / ${role}`,
      sentAt: new Date().toISOString(),
    };
    publishEvent("demo.host-message", message);
    appendEvent("主应用", message.text, message.sentAt);
  });

  document.querySelector<HTMLFormElement>("#message-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.querySelector<HTMLInputElement>("#host-message-input");
    const text = input?.value.trim() ?? "";
    if (!text) return;
    const message: Message = { text, sentAt: new Date().toISOString() };
    publishEvent("demo.host-message", message);
    appendEvent("主应用", text, message.sentAt);
  });

  function updateNavigation(): void {
    const childActive = window.location.hash.startsWith("#/app/basic");
    document.querySelectorAll<HTMLAnchorElement>("[data-route]").forEach((link) => {
      const active = link.dataset.route === (childActive ? "subapp" : "home");
      link.toggleAttribute("aria-current", active);
    });
  }

  window.addEventListener("hashchange", updateNavigation);
  if (!window.location.hash) window.location.hash = "#/";
  updateNavigation();
  ```

- [ ] **步骤 4：完成响应式样式并构建**

  布局使用全宽应用壳、紧凑侧栏和不嵌套的主内容区；状态、输入区、日志和挂载区有明确层次。桌面端最小两列宽度稳定，`720px` 以下切换为单列；卡片圆角不超过 8px，按钮使用 Lucide 图标。

  ```powershell
  vp run micro-frontend#build
  vp run host-basic#build
  vp check
  ```

  预期：运行时和主应用构建成功，工作区静态检查通过。

- [ ] **步骤 5：提交基础主应用**

  ```powershell
  git add apps/host-basic pnpm-lock.yaml package.json
  git commit -m "feat: 添加基础微前端主应用"
  ```

---

### Task 8（任务 8）：补齐文档并完成端到端验收

**文件：**

- 修改：`README.md`
- 创建：`packages/micro-frontend/README.md`
- 修改：`doc/micro-frontend-plan.md`

**接口：**

- 输入：已构建的运行时、主应用和子应用。
- 输出：中文使用说明、可复现开发命令、完整 Vite+ 验证结果和浏览器验收记录。

- [ ] **步骤 1：编写包和工作区中文文档**

  包 README 必须包含：

  ```ts
  import {
    MicroFrontend,
    defineMicroAppLifecycle,
    getGlobalData,
    publishEvent,
    setGlobalData,
    subscribeEvent,
  } from "micro-frontend";
  import type { MicroAppConfig } from "micro-frontend";
  ```

  并说明 HTML 入口、`defineMicroAppLifecycle()` / `micro-app` 生命周期、Hash 路由、相对资源、加载/错误回调和取消订阅。根 README 使用中文说明 `vp install`、`vp run dev`、`vp run ready`，以及两个本地端口。

- [ ] **步骤 2：运行完整自动验证**

  ```powershell
  $env:CI = "true"
  vp install
  vp check
  vp test
  vp run -r build
  ```

  预期：格式、Lint、类型、全部测试和三个项目构建均通过，输出不包含错误或警告。

- [ ] **步骤 3：启动本地开发服务**

  ```powershell
  vp run dev
  ```

  预期：主应用运行在 `http://localhost:5173/`，子应用运行在 `http://localhost:5174/`，两个端口均保持监听。

- [ ] **步骤 4：使用浏览器完成桌面和移动端验收**

  通过 in-app Browser 在 `1440 × 900` 和 `390 × 844` 两种视口验证：

  1. `#/` 不显示子应用内容。
  2. `#/app/basic` 加载并挂载子应用，Shadow DOM 非空。
  3. 保存共享资料后重新进入子应用能看到新值。
  4. 主应用事件在子应用显示，子应用事件在主应用日志中只出现一次。
  5. 离开后重新进入不会重复事件处理函数。
  6. 临时使用无效 `VITE_SUBAPP_URL` 启动时，loading 能结束并出现中文错误状态。
  7. 两种视口均无文字截断、控件重叠、横向溢出或空白主场景。

  保存必要的截图到任务可写的可视化目录，仅用于验收，不提交生成缓存。

- [ ] **步骤 5：最终检查并提交文档**

  ```powershell
  git diff --check
  git status --short
  git add README.md packages/micro-frontend/README.md doc/micro-frontend-plan.md pnpm-lock.yaml
  git commit -m "docs: 补齐微前端运行时使用说明"
  ```

  预期：只剩用户明确保留且与本任务无关的未跟踪文件；本任务所有修改均已提交。
