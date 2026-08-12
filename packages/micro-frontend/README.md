# micro-frontend

`micro-frontend` 是一个以 HTML 为入口的浏览器端微前端运行时。主应用使用 `MicroFrontend` 注册和调度子应用；运行时获取子应用 HTML，将 DOM 和样式挂载到 Shadow DOM，并在沙箱中执行脚本。共享数据和全局事件用于主子应用通信。

## 公共 API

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

`Sandbox` 属于内部实现，不是公共 API。

## 在主应用注册子应用

`MicroFrontend` 接收一个容器元素或 CSS selector。每个 `MicroAppConfig` 包含唯一名称、激活条件和 HTML 入口地址：

```ts
const runtime = new MicroFrontend(".micro-app-container");

const config: MicroAppConfig = {
  name: "subapp-basic",
  route: (location) => location.pathname.startsWith("/app/basic"),
  url: "http://localhost:5174/",
  loading: (show) => {
    document.body.toggleAttribute("data-loading", show);
  },
  error: (error) => {
    console.error("子应用加载失败", error);
  },
};

runtime.registerApp(config);
runtime.start();
```

- `name` 在当前页面中必须唯一。
- `route` 可传字符串或 `(location: Location) => boolean`，用于决定何时挂载和卸载子应用。示例使用 Hash 路由，切换 `#/` 与 `#/app/basic` 不需要服务端回退配置。
- `url` 必须指向子应用的完整 HTML 入口，而不是 JavaScript entry。跨域开发或部署时，子应用服务需要允许主应用获取 HTML、样式和脚本；以 `apps/subapp-basic` 为例，需使用 `rspack serve` 启动开发服务，`rspack preview` 不会附带 CORS 响应头，无法用于主子应用跨域联调。
- `loading(show)` 在加载开始时收到 `true`，并在成功或失败后收到 `false`，适合维护稳定的 loading 状态。
- `error(error)` 接收 HTML 或资源加载阶段的异常。回调中应提供用户可见的错误状态；异常仍会交给应用调度器处理。

## HTML 入口与相对资源

运行时通过 `fetch` 获取 `url` 对应的 HTML，解析其中的 `<style>`、stylesheet `<link>`、`<script>` 和 `<body>`。HTML 中的外部脚本、stylesheet，以及 CSS `url(...)` 相对路径都会以各自的子应用资源地址为基准解析，避免错误地落到主应用域名。

子应用构建产物应保留一个可直接执行的经典脚本入口。`apps/subapp-basic` 使用 Rspack 提供开发服务与构建（`rspack serve` / `rspack build`），产出经典脚本入口，并在最终 HTML 中使用普通 `<script src="...">`；不要把需要浏览器原生 module graph 的源码入口直接交给运行时执行。

## micro-app 生命周期

子应用脚本应通过 `defineMicroAppLifecycle()` 注册 `mount()` 和 `unmount()`。该辅助函数会把生命周期写入沙箱全局对象上的 `micro-app` 键，供运行时解析：

```ts
import { defineMicroAppLifecycle } from "micro-frontend";

async function mount(): Promise<void> {
  // 渲染界面、读取共享数据，并注册本次挂载所需的监听器。
}

async function unmount(): Promise<void> {
  // 移除监听器、计时器和其他副作用，并清空子应用内容。
}

defineMicroAppLifecycle({ mount, unmount });
```

运行时首次激活路由时加载 HTML 和脚本，再调用 `mount()`；路由失活时调用 `unmount()` 并移除 Shadow DOM 容器。重新进入路由会再次调用 `mount()`，因此所有挂载期副作用都必须在 `unmount()` 中对称清理。

## 共享数据与事件

共享数据适合保存可由双方按 key 读取的当前值：

```ts
setGlobalData("demo.profile", { name: "林川", role: "平台工程师" });
const profile = getGlobalData<{ name: string; role: string }>("demo.profile");
```

事件适合广播一次性通知。`subscribeEvent()` 返回 `unsubscribe`，必须在组件销毁或子应用 `unmount()` 时调用，避免重新挂载后重复处理消息：

```ts
const unsubscribe = subscribeEvent<{ text: string }>("demo.message", (message) => {
  console.log(message?.text);
});

publishEvent("demo.message", { text: "状态已更新" });

unsubscribe();
```

事件总线不保存历史消息；需要让重新进入的子应用获得最新状态时，应先用 `setGlobalData()` 保存，再在 `mount()` 中通过 `getGlobalData()` 读取。

## 工作区验证

在仓库根目录运行：

```powershell
vp check
vp test
vp run -r build
```
