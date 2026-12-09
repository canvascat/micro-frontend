# JS 沙箱与 Membrane 内核

JS 隔离核心由三层组成：**`Compartment`**（代码执行槽位与 `with(this)` 包装）、**`Membrane`**（ES `Proxy` 膜隔离与方法 `this` 绑定）与 **`Sandbox`**（内置全局属性、ES2015 常量提升与启停控制），外层再由 **`createSandboxContainer`** 统一编排生命周期与副作用重建。

## 内核类与职责关系

```mermaid
flowchart TB
  SC["createSandboxContainer (沙箱生命周期容器)"] -->|"创建并管理"| SB["Sandbox (extends Compartment)"]
  SB -->|"内部持有"| MB["Membrane (Proxy 膜)"]
  SB -->|"继承"| CP["Compartment (执行环境包装)"]
  MB -->|"创建"| Target["membraneTarget (含 endowments 与不可配置宿主属性)"]
  MB -->|"new Proxy(target, handler)"| Proxy["realmContext / globalThis (WindowProxy)"]
  CP -->|"window.__compartment_globalThis__n__ ="| Proxy
  SC -->|"bootstrapping / mounting"| Patch["patchAtBootstrapping & patchAtMounting"]
```

> 源码索引：`packages/micro-frontend/src/sandbox/core/compartment/index.ts`、`membrane/index.ts`、`sandbox/sandbox.ts`、`sandbox/index.ts`

## Compartment：代码包装与执行槽位

`Compartment`（`src/sandbox/core/compartment/index.ts:L14-L70`）负责把一段子应用脚本绑定到指定的 `WindowProxy` 上执行：

1. **唯一全局槽位**：构造时在 `nativeWindow` 上分配不重复的挂载点 `__compartment_globalThis__<id>__`（如 `window.__compartment_globalThis__0__ = globalProxy`）（`L24-L33`）。
2. **`makeEvaluateFactory(source, sourceURL)`**（`L43-L56`）：生成如下执行模板：
   - 开头通过 `const { window, self, Array, ... } = this;` 把 `constantIntrinsicNames` 提升为局部常量，减少高频全局查找的 Proxy trap 开销。
   - 使用 `with(this){ ... }` 把自由变量查找劫持到 `.bind(window.__compartment_globalThis__<n>__)()` 绑定的 `globalProxy`。
   - 附加 `//# sourceURL=...` 与 `//# sourceMappingURL=...` 保留调试与 Sourcemap 映射。
   - 尾部追加自执行函数通过 `document.currentScript` 移除自身 `<script>` 节点，避免 DOM 残留。
3. **`dispose()`**（`L67-L69`）：从 `nativeWindow` 上删除 `__compartment_globalThis__<id>__` 引用。

## Sandbox：内置对象与 `unscopables` 保护

`Sandbox extends Compartment`（`src/sandbox/core/sandbox/sandbox.ts:L11-L111`）构造每个微应用的隔离全局对象：

- **防逃逸内置属性 `intrinsics`**（`L26-L68`）：
  - `window` / `self` / `globalThis`：getter 全部返回 `realmContext`（沙箱代理本身），拦截 `window.window` 等常见逃逸路径。
  - `top` / `parent`：仅当宿主自身运行在 iframe 中（`incubatorContext !== incubatorContext.parent`）才允许透传，否则返回 `realmContext`。
  - `hasOwnProperty`：根据 `this` 是否为 `realmContext` 决定查本地对象还是同时检查 `target` 与 `incubatorContext`。
  - `eval` 与 `document`（初始化占位于，随后由 `ProxyDocument` 覆写为只读代理）。
- **`constantNames` 与 `Symbol.unscopables`**（`L70-L78`）：
  - 汇总 `intrinsics`、`globalsInES2015`（`Array`、`Object`、`Promise` 等）以及 `whitelistBOMAPIs`（`requestAnimationFrame`、`cancelAnimationFrame`）。
  - 注意：`with(this)` 在查找属性前会检查 `this[Symbol.unscopables]`。`Sandbox` 使用 `array2TruthyObject(without(constantNames, ...Object.keys(intrinsics)))`（底层调用 `Object.create(null)`，见 `src/sandbox/shared/common.ts:L164-L176`）构造无原型链的 `unscopables` 表，让 ES2015 标准内置符号在 `with` 中跳过慢速 `has` 陷阱，同时**绝不把 `intrinsics`（如 `window`、`document`）放入 `unscopables`**，以防沙箱逃逸。
- **启停状态**（`L98-L110`）：`active()` 调用 `membrane.unlock()`；`inactive()` 调用 `membrane.lock()`。

## Membrane：Proxy 隔离与方法重绑定

`Membrane`（`src/sandbox/core/membrane/index.ts:L42-L250`）维护独立 `target` 对象与 `incubatorContext`（宿主 `nativeWindow`）之间的双层代理膜。

### 1. 初始化 `createMembraneTarget`

`createMembraneTarget(endowments, incubatorContext)`（`src/sandbox/core/membrane/util.ts:L30-L82`）：

- 先写入 `endowments`（若值符合属性描述符特征则走 `defineProperty`）。
- 再遍历 `incubatorContext` 上所有**不可配置（`!descriptor?.configurable`）**的自有属性，将描述符冻结（`freeze(descriptor)`）后复制到 `target`，并记录带有 `getter` 的属性到 `propertiesWithGetter`。这样既满足 ES `Proxy` 不变量要求（不能对不存在于 `target` 上的属性报告为不可配置），又能防止修改原生描述。

### 2. Proxy Trap 拦截规则

| Trap                       | 关键逻辑                                                                                                                                                                                                                                                                                                                                       | 源码位置                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `set`                      | 若 `!locking`：命中白名单（`System`、`__cjsWrapper`、开发环境 `__REACT_ERROR_OVERLAY_GLOBAL_HOOK__` / `event`）则同步写入 `incubatorContext`；否则写入 `membraneTarget`（若原为宿主可写属性则按原描述符在 `membraneTarget` 建数据属性），并记录到 `modifications`。`locking` 为 `true` 时忽略写入并返回 `true`（避免严格模式抛 `TypeError`）   | `membrane/index.ts:L70-L110`  |
| `get`                      | `Symbol.unscopables` 返回 `unscopables`；`endowments` 直接返回 `membraneTarget[p]`；带 getter 的不可配置属性回读 `incubatorContext`；否则优先读 `membraneTarget`，没有则回退 `incubatorContext`。冻结属性直接返回；命中 `globalsInBrowser` 或 `useNativeWindowForBindingsProps`（如 `fetch`）的可调用函数通过 `rebindTarget2Fn` 绑定执行上下文 | `membrane/index.ts:L112-L151` |
| `has`                      | `p in membraneTarget                                                                                                                                                                                                                                                                                                                           |                               | p in incubatorContext`（支撑 `with`与`in` 检测） | `membrane/index.ts:L155-L157` |
| `getOwnPropertyDescriptor` | 优先从 `membraneTarget` 取，否则从 `incubatorContext` 取并在 `descriptorTargetMap` 标记来源（非自身属性强制将 `configurable` 置为 `true` 以遵守 Proxy 不变量）                                                                                                                                                                                 | `membrane/index.ts:L159-L185` |
| `ownKeys`                  | 去重合并 `incubatorContext` 与 `membraneTarget` 的 `Reflect.ownKeys`                                                                                                                                                                                                                                                                           | `membrane/index.ts:L188-L190` |
| `defineProperty`           | 依据 `descriptorTargetMap` 决定定义在 `incubatorContext` 还是 `membraneTarget`                                                                                                                                                                                                                                                                 | `membrane/index.ts:L192-L204` |
| `deleteProperty`           | 仅从 `membraneTarget` 与 `modifications` 删除，不触碰宿主                                                                                                                                                                                                                                                                                      | `membrane/index.ts:L206-L215` |
| `getPrototypeOf`           | 返回 `Reflect.getPrototypeOf(incubatorContext)`，保证 `window instanceof Window` 为 `true`                                                                                                                                                                                                                                                     | `membrane/index.ts:L218-L220` |

### 3. `rebindTarget2Fn`：避免 `Illegal invocation`

许多浏览器原生全局方法（如 `fetch`、`alert`、`addEventListener`）直接以 `Proxy` 作为 `this` 调用会抛出 `TypeError: Illegal invocation`。`rebindTarget2Fn(target, fn, receiver)`（`src/sandbox/core/membrane/util.ts:L94-L168`）：

- 仅对满足 `isCallable(fn) && !isBoundedFunction(fn) && !isConstructable(fn)` 的函数进行包装，并通过 `WeakMap` 缓存包装结果。
- 调用时通过 `Function.prototype.apply.call(typedValue, target, args.map(arg => arg === receiver ? target : arg))`，既修正 `this`，又把参数中误传的代理 `receiver` 还原为真实 `target`（其中 `fetch` 等显式映射到 `nativeWindow`）。
- 复制原函数自有属性、`prototype`（避免原型链只读属性赋值报错）以及原始 `toString()` 行为，兼容第三方库的 `isNative` 检测。

## `createSandboxContainer`：挂载与卸载顺序保证

`createSandboxContainer`（`src/sandbox/core/sandbox/index.ts:L9-L90`）协调沙箱激活与两阶段补丁：

```mermaid
flowchart LR
  Boot["构造阶段: patchAtBootstrapping -> bootstrappingFrees"] --> M1["mount Step 1: sandbox.active()"]
  M1 --> M2["mount Step 2: 重建 bootstrapping 副作用 (如动态样式表)"]
  M2 --> M3["mount Step 3: patchAtMounting -> mountingFrees"]
  M3 --> M4["mount Step 4: 重建 mounting 副作用"]
  M4 --> U1["unmount: 依次执行 free() 生成 sideEffectsRebuilds"]
  U1 --> U2["unmount: sandbox.inactive() 锁定 Membrane"]
```

- **构造期即启用 `patchAtBootstrapping`**：确保子应用脚本加载与首轮执行过程中产生的动态 `<style>` / `<link>` 副作用立刻被捕获。
- **每次 `mount` 重建与重置**：先 `active()` 解锁代理，再按序恢复 `bootstrapping` 期间留存的副作用，随后重新挂载一次性的 `mounting` 补丁（事件监听、定时器、`history`、`document` 代理）。
- **`unmount` 收集 `rebuild` 函数**：收集 `[...bootstrappingFrees, ...mountingFrees].map(free => free())` 供下一次 `mount` 使用，并调用 `sandbox.inactive()` 阻止残留异步任务继续污染上下文。
