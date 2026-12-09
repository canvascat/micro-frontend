# 架构总览

`packages/micro-frontend` 是一个基于 **HTML 入口（HTML Entry）**、**Shadow DOM 样式隔离**、**Proxy Membrane JS 沙箱** 与 **single-spa 路由编排** 的微前端运行时库。本文档基于源码生成，所有机制结论均附带精确源码位置索引。

## 总体分层架构

```mermaid
flowchart TB
  Host["主应用 (Host)"] -->|"MicroFrontend / registerApp / start"| Orch["编排层: MicroFrontend & MicroApp"]
  Sub["子应用 (Subapp)"] -->|"defineMicroAppLifecycle"| Orch
  Orch -->|"路由激活与状态机"| SingleSpa["single-spa v6"]
  Orch -->|"加载入口 HTML"| Loader["加载层: html-loader & fetch-text"]
  Orch -->|"创建隔离容器"| Shadow["Shadow DOM (<shadow-root> / <app-html>)"]
  Orch -->|"createSandboxContainer"| SandboxCore["沙箱内核: Sandbox -> Compartment -> Membrane"]
  SandboxCore -->|"patchAtBootstrapping / patchAtMounting"| Patchers["补丁层: ProxyDocument / 原型补丁 / Window 补丁"]
  Patchers -->|"动态 script / link 转译"| Transpiler["资源转译层: assets-transpiler & deferred-queue"]
  Host <-->|"setGlobalData / publishEvent"| Bridge["原生 Realm 通信桥 (nativeWindow)"]
  Sub <-->|"getGlobalData / subscribeEvent"| Bridge
```

- **编排层**：[`MicroFrontend`](https://github.com/canvascat/micro-frontend/blob/main/packages/micro-frontend/src/micro-frontend.ts) 对接 `single-spa` 完成路由注册与启停；[`MicroApp`](https://github.com/canvascat/micro-frontend/blob/main/packages/micro-frontend/src/micro-app.ts) 管理单个子应用的 HTML 拉取、Shadow DOM 构建、沙箱实例化与生命周期调度。
- **加载与转译层**：`loader` 负责解析入口 HTML 及其静态 `<style>` / `<link>` / `<script>`；`assets-transpiler` 负责子应用运行期动态插入的 `<script>` 与 `<link>` 的拉取、Blob URL 改写与同步顺序保障。
- **沙箱内核与补丁层**：`Compartment` 提供全局槽位与 `with(this)` 执行包装；`Membrane` 基于 ES `Proxy` 拦截全局读写；`patchers` 拦截 `document`、`head`/`body`、`window` 与 DOM 原型方法，将副作用收敛在子应用自身作用域内。
- **通信层**：通过 [`Reflect.construct(Function, ["return window"])`](https://github.com/canvascat/micro-frontend/blob/main/packages/micro-frontend/src/sandbox/global/env.ts) 逃逸出沙箱代理作用域，在真实宿主 `nativeWindow` 上提供共享数据读写与 `CustomEvent` 事件总线。

> 源码入口：`packages/micro-frontend/src/index.ts:L1-L5`

## 公共 API 与内部边界

`packages/micro-frontend` 仅通过入口文件暴露最小公共 API，沙箱、补丁与加载器均属于内部实现：

| 导出符号                          | 类型     | 职责                                            | 源码位置                             |
| --------------------------------- | -------- | ----------------------------------------------- | ------------------------------------ |
| `MicroFrontend`                   | Class    | 主应用侧微前端调度器（注册、注销、启动）        | `src/micro-frontend.ts:L5-L73`       |
| `MicroAppConfig`                  | Type     | 子应用注册配置接口（名称、路由、URL、状态回调） | `src/micro-app.ts:L12-L18`           |
| `defineMicroAppLifecycle`         | Function | 子应用注册 `mount` / `unmount` 生命周期钩子     | `src/micro-app.ts:L154-L156`         |
| `setGlobalData` / `getGlobalData` | Function | 基于原生 `window` 的非响应式键值共享            | `src/sandbox/global/data.ts:L7-L16`  |
| `publishEvent` / `subscribeEvent` | Function | 基于原生 `window` 的 `CustomEvent` 事件总线     | `src/sandbox/global/event.ts:L6-L14` |

> 源码索引：`packages/micro-frontend/src/index.ts:L1-L5`、`packages/micro-frontend/src/sandbox/index.ts:L1-L3`

## 源码模块地图

| 目录 / 模块                     | 核心职责                                                                    | 关键文件                                                                |
| ------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 入口与编排                      | `single-spa` 集成、子应用容器与生命周期胶水                                 | `src/index.ts`、`src/micro-frontend.ts`、`src/micro-app.ts`             |
| `src/loader/`                   | HTML 入口文本抓取、静态资源抽取、CSS 相对路径改写                           | `fetch-text.ts`、`html-loader.ts`、`index.ts`                           |
| `src/sandbox/core/compartment/` | `Compartment` 全局槽位注册与 `with(this)` 执行工厂                          | `index.ts`                                                              |
| `src/sandbox/core/membrane/`    | ES `Proxy` 膜隔离、不可配置属性同步、方法 `this` 重绑定                     | `index.ts`、`util.ts`                                                   |
| `src/sandbox/core/sandbox/`     | `Sandbox` 实例、ES2015/BOM 白名单、`createSandboxContainer` 容器            | `sandbox.ts`、`index.ts`、`global.ts`                                   |
| `src/sandbox/patchers/`         | `ProxyDocument`、DOM 原型补丁、CSSOM 重建与 `window` 副作用回收             | `index.ts`、`document/*`、`window/*`                                    |
| `src/sandbox/shared/`           | 动态 `script`/`link` 转译、同步队列、LRU Fetch 缓存、通用工具               | `assets-transpiler/*`、`deferred-queue/*`、`fetch-utils/*`、`common.ts` |
| `src/sandbox/global/`           | 原生 Realm 逃逸（`nativeWindow`/`nativeDocument`/`nativeLocation`）与通信桥 | `env.ts`、`data.ts`、`event.ts`                                         |

## 核心架构取舍

1. **Shadow DOM + 代理沙箱 vs `iframe`**：子应用运行在主页面同一渲染上下文中，通过 `<shadow-root>`（`mode: "open"`）隔离样式与 DOM 树，通过 `Proxy` 拦截全局读写。相比 `iframe`，弹层无需跨文档通信即可定位，主子应用共享同一浏览器 `History` 与运行时通信通道，同时避免全局样式与全局变量污染。
2. **经典 IIFE 脚本执行 vs 原生 ESM**：`MicroApp.load` 通过 `<script>` 注入 `makeEvaluateFactory` 生成的 `with(this)` 包装代码并绑定 `window.__compartment_globalThis__<n>__`（`src/sandbox/core/compartment/index.ts:L43-L56`）。由于 `with` 语义与经典函数作用域要求，子应用需构建为非 ES Module 的经典 IIFE 脚本（参见 [工作区说明](/guide/workspace)）。
3. **卸载驻留（Lock 而非 Dispose）**：`MicroApp.unmount` 调用 `sandboxContainer.unmount()`，仅回收事件/定时器副作用并将 `Membrane` 上锁（`locking = true`），**不调用** `sandboxContainer.unload()`（`src/micro-frontend.ts:L47-L51`、`src/sandbox/core/sandbox/index.ts:L77-L88`）。再次激活路由时可直接复用同一沙箱与动态样式表重建，显著降低二次挂载开销。

## 深入阅读导览

- [应用编排与生命周期](/wiki/lifecycle)：从 `MicroFrontend.registerApp` 到 `load` / `mount` / `unmount` / 二次挂载的完整状态流。
- [HTML 加载与资源转译](/wiki/loader-and-assets)：静态 HTML 解析、CSS 相对路径转换与动态 `<script>` / `<link>` 转译链路。
- [JS 沙箱与 Membrane 内核](/wiki/sandbox-core)：`Compartment`、`Sandbox`、`Membrane` 代理陷阱与副作用重建机制。
- [DOM / Document 与 Window 补丁](/wiki/patchers)：`ProxyDocument`、Shadow DOM 事件目标修正、`styled-components` CSSOM 重建与原生原型补丁。
- [跨沙箱通信与原生 Realm](/wiki/global-bridge)：如何穿透嵌套 `with` 代理获取原生 `window`，以及全局数据与事件总线实现。
