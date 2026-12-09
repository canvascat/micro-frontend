# 应用编排与生命周期

主应用通过 `MicroFrontend` 接入 `single-spa`，并在路由激活时延迟创建 `MicroApp` 实例，完成 HTML 加载、沙箱启动、子应用渲染与卸载回收的闭环。

## 端到端生命周期时序

```mermaid
sequenceDiagram
  autonumber
  participant Host as "主应用 (Host)"
  participant MF as "MicroFrontend"
  participant SS as "single-spa"
  participant MA as "MicroApp"
  participant SC as "SandboxContainer"
  participant Sub as "子应用 (Subapp)"

  Host->>MF: "new MicroFrontend(container)"
  Host->>MF: "registerApp(appConfig)"
  MF->>SS: "registerApplication({ name, app: loadApp, activeWhen })"
  Host->>MF: "start()"
  MF->>SS: "start()"

  Note over SS,Sub: "1. 路由首次匹配 (Load & Bootstrap)"
  SS->>MF: "loadApp(appConfig)"
  MF->>Host: "appConfig.loading(true)"
  MF->>MA: "new MicroApp(appConfig) -> createShadowRoot()"
  MF->>MA: "load()"
  MA->>MA: "loadHtml(url) -> 注入 style 与 appRoot 到 shadowRoot"
  MA->>SC: "createSandboxContainer() & sandboxContainer.mount(shadowRoot)"
  MA->>Sub: "插入 defer script 并执行 makeEvaluateFactory(code)"
  Sub->>MA: "defineMicroAppLifecycle({ mount, unmount })"
  MF->>Host: "appConfig.loading(false)"

  Note over SS,Sub: "2. 挂载 (Mount)"
  SS->>MA: "mount(getAppContainer())"
  MA->>MA: "container.appendChild(shadowRootContainer)"
  MA->>SC: "sandboxContainer.mount(shadowRoot)"
  MA->>Sub: "lifeCycles.mount()"

  Note over SS,Sub: "3. 卸载 (Unmount)"
  SS->>MA: "unmount()"
  MA->>Sub: "lifeCycles.unmount()"
  MA->>SC: "sandboxContainer.unmount() (释放副作用并 lock)"
  MA->>MA: "shadowRootContainer.remove()"

  Note over SS,Sub: "4. 路由再次激活 (Remount)"
  SS->>MA: "mount(getAppContainer())"
  MA->>SC: "sandboxContainer.mount(shadowRoot) (unlock + 重建副作用)"
  MA->>Sub: "lifeCycles.mount()"
```

> 源码索引：`packages/micro-frontend/src/micro-frontend.ts:L13-L72`、`packages/micro-frontend/src/micro-app.ts:L22-L156`

## MicroFrontend：主应用调度器

`MicroFrontend` 封装了 `single-spa` 的应用注册与容器解析逻辑（`src/micro-frontend.ts:L5-L73`）：

| 方法 / 成员              | 行为与边界约束                                                                                                                  | 源码位置                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `constructor(container)` | 接收 CSS 选择器字符串或真实 `HTMLElement` 作为子应用统一挂载舞台                                                                | `src/micro-frontend.ts:L9-L11`  |
| `registerApp(appConfig)` | 通过 `singleSpa.getAppNames()` 幂等去重；同名应用不会重复注册                                                                   | `src/micro-frontend.ts:L13-L23` |
| `unregisterApp(name)`    | 若存在对应名称则调用 `singleSpa.unregisterApplication(name)`                                                                    | `src/micro-frontend.ts:L25-L31` |
| `start()`                | 由内部 `started` 标记保证 `singleSpa.start()` 在全生命周期只调用一次                                                            | `src/micro-frontend.ts:L33-L38` |
| `loadApp(appConfig)`     | `try/catch/finally` 包裹 `microApp.load()`：异常触发 `appConfig.error` 并向上抛错；无论成败都在 `finally` 复位 `loading(false)` | `src/micro-frontend.ts:L40-L58` |
| `getAppContainer()`      | 若 `container` 为选择器，则在每次 `mount` 时通过 `document.querySelector` 查找，缺失则抛出 `未找到子应用容器: <selector>`       | `src/micro-frontend.ts:L60-L72` |

::: tip 为什么每次 `mount` 才查找容器？
`single-spa` 注册与首屏调度可能发生在宿主布局渲染之前，或容器节点在路由切换期间动态重建。`loadApp` 将 `getAppContainer()` 延迟到返回给 `single-spa` 的 `mount` 回调中求值（`src/micro-frontend.ts:L49`），避免过早绑定失效 DOM。
:::

## MicroApp：单应用运行时单元

### 1. Shadow DOM 与结构模板

`MicroApp` 构造时会创建 `<shadow-root>` 宿主元素并附加 `mode: "open"` 的 Shadow Root（`src/micro-app.ts:L33,L120-L124`）。
`load()` 加载 HTML 后校验 `appRoot` 及其中的 `<app-head>`、`</app-body>`（常量定义在 `src/sandbox/constant.ts:L1-L3`），将解析后的内联 `<style>` 与外部 `<link>` 样式表按顺序转成 `<style type="text/css">` 插入 `<app-head>`，再把 `appRoot` 挂入 `shadowRoot`（`src/micro-app.ts:L40-L56,L126-L136`）。

### 2. 沙箱初始化与脚本执行时机

在执行子应用脚本之前，`MicroApp.load()` 完成以下准备（`src/micro-app.ts:L58-L81`）：

1. 构造 `defaultNodeTransformer`，绑定当前子应用 `this.url` 与 `defaultModuleResolver`。
2. 调用 `createSandboxContainer(this.name, () => shadowRoot, { fetch: window.fetch, nodeTransformer: defaultNodeTransformer, globalContext: nativeWindow })`。
3. 调用 `patchSandbox(sandbox)`，为 `svg-sprite-loader` 场景注入 `__SVG_SPRITE__` 标志位（`src/micro-app.ts:L104-L118`）。
4. 调用 `this.sandboxContainer.mount(shadowRoot)` 预先激活沙箱与补丁，确保脚本初始化阶段的顶层代码（如动态插入样式、访问 `document`）即刻处于代理保护中。
5. 将每个脚本通过 `sandbox.makeEvaluateFactory(script.code, script.url)` 包装后创建 `<script defer="defer">`（如有外链 URL 则记录到 `scriptNode.dataset.src`），并附加到宿主 `nativeDocument.body` 执行。

### 3. 生命周期注册与容错

子应用脚本执行过程中调用 `defineMicroAppLifecycle({ mount, unmount })`（`src/micro-app.ts:L154-L156`）：

```ts
export function defineMicroAppLifecycle(options: MicroAppLifecycle) {
  Object.assign(globalThis, { [LIFE_CIRCLES_KEY]: options });
}
```

- 在沙箱 `with(this)` 作用域下，`globalThis` 指向 `sandbox.globalThis`（`Membrane` 代理），因此生命周期对象实际写入各自沙箱的 `target["micro-app"]` 上，彼此隔离。
- `getLifeCycles()` 从 `this.sandboxContainer.instance.globalThis["micro-app"]` 读取钩子；若缺失 `mount` 或 `unmount`，只打印错误日志并回退到 `() => Promise.resolve()`，避免单个子应用阻塞整个 `single-spa` 调度链（`src/micro-app.ts:L138-L151`）。

### 4. 挂载、卸载与再激活差异

- **挂载 `mount(container)`**（`src/micro-app.ts:L85-L90`）：
  1. 将 `shadowRootContainer` 挂载到主应用目标容器 `container`。
  2. 调用 `await this.sandboxContainer.mount(shadowRoot)`（首次挂载或从 `unmount` 恢复时重建副作用）。
  3. 调用子应用自身的 `await this.getLifeCycles().mount()`。
- **卸载 `unmount()`**（`src/micro-app.ts:L92-L102`）：
  使用嵌套 `try / finally` 严格保证清理顺序：
  1. 先执行子应用 `lifeCycles.unmount()`（即使子应用抛错，后续清理仍会执行）。
  2. 再执行 `sandboxContainer.unmount()` 释放补丁副作用并将沙箱 `lock()`。
  3. 最后将 `shadowRootContainer` 从宿主 DOM 中移除（保留在 `MicroApp` 实例内存中以供二次挂载）。

::: warning `unmount` 与 `unload` 的区别
`sandboxContainer.unmount()` 只释放监听器/定时器并锁定沙箱，同时生成 `sideEffectsRebuilds` 列表供下次 `mount()` 恢复（`src/sandbox/core/sandbox/index.ts:L77-L83`）；而 `sandboxContainer.unload()` 会调用 `sandbox.dispose()` 删除 `window.__compartment_globalThis__<n>__` 并清理 `sandboxConfigWeakMap`（`src/sandbox/core/sandbox/index.ts:L85-L88`）。目前 `MicroApp` 对接 `single-spa` 返回 `{ bootstrap, mount, unmount }`，未在 `single-spa` 侧触发 `unload`。
:::
