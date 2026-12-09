# DOM / Document 与 Window 补丁

`src/sandbox/patchers/` 负责把子应用运行期对全局 `document`、`window`、`history` 以及 DOM 原型的操作收敛到各自的 Shadow DOM 与沙箱上下文中，并在卸载时对称清理副作用、在二次挂载时恢复必要的样式状态。

## 补丁体系全景

```mermaid
flowchart TB
  Boot["patchAtBootstrapping (常驻型文档补丁)"] --> DocPatch["document/index.ts: patch()"]
  Mount["patchAtMounting (挂载期全量补丁)"] --> WinInterval["window/interval.ts (setInterval 清理)"]
  Mount --> WinListener["window/window-listener.ts (addEventListener + Shadow 目标修正)"]
  Mount --> WinHistory["window/history-listener.ts (g_history.listen 回收与重建)"]
  Mount --> DocPatch

  DocPatch --> ProxyDoc["proxy-document.ts: ProxyDocument & head/body 劫持"]
  DocPatch --> Proto["prototype/index.ts: 全局原型引用计数补丁"]
  ProxyDoc --> RootC["proxy/root-container.ts (挂载 container.sandbox)"]
  ProxyDoc --> DocListener["proxy/listener.ts (document 事件清理与修正)"]
  ProxyDoc --> CurScript["proxy/current-script.ts (还原 dataset.src)"]
  Proto --> MO["mutation-observer.ts"]
  Proto --> CDP["compare-document-position.ts"]
  Proto --> PN["parent-node.ts"]
```

> 源码索引：`packages/micro-frontend/src/sandbox/patchers/index.ts:L1-L39`

## `ProxyDocument`：文档代理与节点劫持

`patchProxyDocument(sandbox, getContainer)`（`src/sandbox/patchers/document/proxy-document.ts:L53-L266`）为每个沙箱生成独立的 `document` `Proxy` 并写入 `sandbox.addIntrinsics({ document, __isProxyDocument: true })`：

### 1. 属性与查询方法路由

| 访问属性 / 方法                           | 路由目标与说明                                                                                                                                                              | 源码位置                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `head` / `body`                           | 重定向到 Shadow DOM 内的 `<app-head>` / `<app-body>`（`querySelector(appHeadTagName / appBodyTagName)`）                                                                    | `proxy-document.ts:L68-L89,L234-L240`                           |
| `defaultView`                             | 返回 `proxyWindow`（沙箱 `window`）                                                                                                                                         | `proxy-document.ts:L121`                                        |
| `documentURI` / `URL`                     | 返回 `proxyWindow.location?.href`                                                                                                                                           | `proxy-document.ts:L122`                                        |
| `documentElement` / `scrollingElement`    | 透传 `nativeDocument` 对应节点，保证滚动位置计算正确                                                                                                                        | `proxy-document.ts:L124-L125`                                   |
| `activeElement`                           | 返回容器 `<app-body>`                                                                                                                                                       | `proxy-document.ts:L126`                                        |
| `forms` / `images` / `links`              | 在 Shadow DOM `container` 内执行 `querySelectorAll`                                                                                                                         | `proxy-document.ts:L127-L129`                                   |
| `scripts` / `currentScript`               | 通过 `resolveScript` 把 `dataset.src` 还原为 `src` 属性供 Webpack/Rspack `publicPath: "auto"` 计算路径                                                                      | `proxy-document.ts:L130-L133`、`proxy/current-script.ts:L1-L22` |
| `shadowProperties` / `shadowMethods`      | `childElementCount`、`children`、`contains`、`getSelection`、`elementFromPoint` 等优先代理到 Shadow `container`，不存在则回退 `nativeDocument`                              | `constant.ts:L2-L27`、`proxy-document.ts:L135-L144`             |
| `querySelector(All)` / `getElement(s)By*` | 在 `container` 内查询；对 `"script"`、`"head"`、`"body"` 做专门映射，其余委托给 `container`                                                                                 | `proxy-document.ts:L168-L232`                                   |
| `createElement`                           | 创建元素时通过 `nativeWindow.__currentLockingSandbox__` 互斥锁把元素归属信息写入 `elementAttachSandboxAndConfigMap`（`WeakMap`），供后续 `head`/`body` 插入劫持识别归属沙箱 | `proxy-document.ts:L49,L147-L166`                               |

### 2. `<app-head>` 与 `<app-body>` 插入劫持及 CSSOM 重建

`patchDocumentHeadAndBodyMethods(container)`（`proxy-document.ts:L268-L379`）监听并覆写 `<app-head>` / `<app-body>` 的 `appendChild`、`insertBefore` 与 `removeChild`（若节点尚未挂载则先用 `MutationObserver` 等待就绪）：

- **`STYLE` / `LINK` 节点**（`document/common.ts:L149-L181`）：
  1. 标记插入目标符号 `[styleElementTargetSymbol] = "head" | "body"` 与参考节点索引 `[styleElementRefNodeNo]`，保证二次挂载顺序不变。
  2. 调用 `nodeTransformer`（`transpileAssets`）转换资源 URL 并追加到 `<app-head>` 或 `<app-body>`，同时记录进 `dynamicStyleSheetElements`。
- **`SCRIPT` 节点**（`document/common.ts:L183-L225`）：
  1. 对同步外链脚本通过 `prepareDeferredQueue` 串行排队，调用 `nodeTransformer` 转译脚本。
  2. **统一追加到 `nativeDocument.body`**，防止浏览器环境下 `document.currentScript` 为 `undefined`。
- **`styled-components` / Emotion CSSOM 保存与重建**（`document/index.ts:L65-L122`、`document/common.ts:L105-L125,L299-L328`）：
  - 浏览器规范会在 `<style>` 移出 DOM 时清空其 `sheet.cssRules`。对于无 `textContent` 但存在 `sheet.cssRules` 的 CSS-in-JS 样式节点（`isStyledComponentsLike`），`free()` 阶段将其 `cssRules` 缓存到 `styledComponentCSSRulesMap`（`WeakMap`）。
  - 再次 `mount()` 触发 `rebuild(container)` 时，重新按 `refNo` 插入 `<style>` / 克隆后的 `<link rel="stylesheet">`（等待 `onload`），随后遍历 `insertRule` 恢复动态 CSS 规则。

## 原生原型补丁（多实例引用计数）

某些第三方库或框架内部会调用宿主原型方法并直接传入代理对象，导致宿主浏览器抛出类型错误。`patchPrototypes()`（`src/sandbox/patchers/document/prototype/index.ts:L5-L15`）配合 `calcAppCount` / `isAllAppsUnmounted`（`document/common.ts:L67-L94`）维护计数，**仅当全部微应用都卸载后才还原原生原型**：

| 补丁目标                                 | 解决的问题                                                                                                                                                                                                                                                   | 源码位置                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `MutationObserver.prototype.observe`     | 当 `target instanceof Document`（实为未匹配真实 DOM 节点的 `ProxyDocument`）时改传 `nativeDocument`                                                                                                                                                          | `prototype/mutation-observer.ts:L5-L30`                                                           |
| `Node.prototype.compareDocumentPosition` | 当比较参数 `node instanceof Document` 时改传 `nativeDocument`，避免 TypeError                                                                                                                                                                                | `prototype/compare-document-position.ts:L5-L24`                                                   |
| `Node.prototype.parentNode` getter       | 读取 `parentNode` 时通过节点或 `shadowRoot` 上的 `.sandbox`（由 `patchRootContainer` 挂载）设置 `setCurrentRunningSandbox` 并微任务复位；当 `parentNode instanceof Document` 时返回当前运行沙箱的 `proxy.document`，修正 `html.parentNode === document` 判断 | `prototype/parent-node.ts:L5-L47`、`document/context.ts:L6-L30`、`proxy/root-container.ts:L3-L15` |

## 事件目标修正与 Window 副作用回收

### 1. Shadow DOM `event.target` 重定向

在 Shadow DOM 内部点击元素并冒泡到外部 `document` 或 `window` 时，浏览器出于封装特性会把 `event.target` 重定向为 Shadow 宿主节点，导致 React 16/17 合成事件或业务委托监听无法识别真实触发节点。`rewriteShadowDomEventTarget`（`src/sandbox/patchers/window/window-listener.ts:L6-L30`）包装所有通过 `proxyWindow.addEventListener` 与 `proxyDocument.addEventListener` 注册的监听器：

- 若 `event.composed` 为 `true`，通过 `event.composedPath()[0]` 取回真实触发节点，并以 `Object.defineProperty(event, "target", { value: actualTarget, writable: false })` 覆写后再调用原监听器。

### 2. Window 侧三类卸载回收补丁

| 补丁模块                     | 拦截能力                                                                             | 卸载行为                                                                                 | 源码位置                              |
| ---------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------- |
| `window/interval.ts`         | 包装 `global.setInterval` / `clearInterval`，记录活跃定时器 ID                       | 清理所有未清除的 `intervalId` 并还原原生函数                                             | `window/interval.ts:L4-L25`           |
| `window/window-listener.ts`  | 包装 `global.addEventListener` / `removeEventListener`，映射原监听与 `proxyListener` | 遍历 `listenerMap` 注销全部残留监听并还原原生函数                                        | `window/window-listener.ts:L41-L95`   |
| `window/history-listener.ts` | 针对存在 `window.g_history.listen` 的场景（如 umi）记录并回收未卸载监听              | 卸载残留监听；返回 `rebuild()` 以便再次挂载时恢复初始绑定的监听                          | `window/history-listener.ts:L11-L60`  |
| `document/proxy/listener.ts` | 通过 `useMicroListener(nativeDocument)` 在 `proxyDocument` 上接管事件监听            | 卸载时调用 `clearDocumentListener()` 清理所有通过 `document.addEventListener` 注册的监听 | `document/proxy/listener.ts:L13-L106` |
