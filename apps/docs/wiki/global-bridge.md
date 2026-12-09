# 跨沙箱通信与原生 Realm

由于子应用代码运行在 `with(window.__compartment_globalThis__n__)` 包裹的 `Membrane` 代理作用域中，直接访问 `window` 或 `globalThis` 只能读写当前子应用的隔离 `target`，无法在主应用与多个子应用之间直接互通。`src/sandbox/global/` 通过**原生 Realm 逃逸**构建了统一的宿主侧通信底座。

## 原生 Realm 逃逸机制

```mermaid
flowchart LR
  subgraph SubA["子应用 A 沙箱 (with Proxy A)"]
    CallA["setGlobalData / publishEvent"]
  end
  subgraph SubB["子应用 B 沙箱 (with Proxy B)"]
    CallB["getGlobalData / subscribeEvent"]
  end
  subgraph Host["宿主主应用"]
    CallH["主应用调用公共 API"]
  end

  CallA -->|"Reflect.construct(Function, ['return window'])"| NativeWin["nativeWindow (真实宿主 Window)"]
  CallB -->|"Reflect.construct(Function, ['return window'])"| NativeWin
  CallH --> NativeWin
  NativeWin --> DataKey["nativeWindow['qt_global_data']"]
  NativeWin --> EventBus["nativeWindow CustomEvent"]
```

> 源码索引：`packages/micro-frontend/src/sandbox/global/env.ts:L1-L5`、`data.ts:L1-L16`、`event.ts:L1-L14`、`constant.ts:L5`

### 为什么 `env.ts` 能穿透任何多层 `Proxy`？

在 [`src/sandbox/global/env.ts`](https://github.com/canvascat/micro-frontend/blob/main/packages/micro-frontend/src/sandbox/global/env.ts) 中，运行时通过如下一行获取真实全局对象：

```ts
const getNativeWindow = Reflect.construct(Function, ["return window"]) as () => Window;

export const nativeWindow = getNativeWindow();
export const nativeDocument = nativeWindow.document;
export const nativeLocation = nativeWindow.location;
```

- 在 JavaScript 规范中，通过 `Function` 构造器动态创建的函数总是在**全局词法作用域（Global Realm）**中编译执行，**不会捕获外层的 `with(proxy)` 词法环境**。
- 使用 `Reflect.construct(Function, ...)` 可以在代理拦截下同样构造出原生 `Function` 实例，执行后返回的 `window` 即为宿主的真实 `nativeWindow`。
- 这也是 `loadHtml` 使用 `nativeLocation.href` 解析基准地址、`MicroApp` 通过 `nativeDocument.body` 执行 `<script>`、`Membrane` 将 `fetch` 绑定到 `nativeWindow` 的共同基础。

## 共享数据：`setGlobalData` / `getGlobalData`

实现位于 `src/sandbox/global/data.ts:L1-L16`：

- 数据直接存储在 `nativeWindow[globalDataKey]`（即 `nativeWindow["qt_global_data"]`，见 `src/sandbox/constant.ts:L5`）的普通对象字典中。
- `setGlobalData<T>(key, value)` 会初始化或更新字典对应键值并回写到 `nativeWindow["qt_global_data"]`。
- `getGlobalData<T>(key)` 直接读取当前字典快照。
- **设计定位**：属于**非响应式键值存储**，适合保存用户资料、鉴权上下文、全局配置等需要子应用在 `mount()` 或任意时刻主动拉取的最新状态。

## 事件总线：`publishEvent` / `subscribeEvent`

实现位于 `src/sandbox/global/event.ts:L1-L14`：

- `publishEvent<T>(topic, event)` 在 `nativeWindow` 上派发 `new CustomEvent<T>(topic, { detail: event })`。
- `subscribeEvent<T>(topic, handler)` 在 `nativeWindow` 上注册 `addEventListener(topic, ...)`，自动解包 `(event as CustomEvent<T>).detail` 后回调 `handler`，并返回无参的 `unsubscribe` 清理函数。
- **内存安全约束**：由于监听器直接挂载在 `nativeWindow` 上，**不会随子应用 `Window` 补丁自动释放**（也不应该被释放，否则主应用或跨应用监听会失效）。因此，子应用必须在 `unmount()` 中显式调用 `subscribeEvent` 返回的 `unsubscribe()` 函数。

## 推荐通信组合模式

因为 `CustomEvent` 不重放历史消息：

1. **状态变更**：发布方先调用 `setGlobalData(key, nextState)` 更新共享快照，再调用 `publishEvent(topic, payload)` 通知当前在线的订阅方。
2. **冷启动 / 二次挂载**：子应用在 `mount()` 中先调用 `getGlobalData(key)` 同步最新状态，再注册 `subscribeEvent(topic, handler)` 响应后续增量通知，并在 `unmount()` 中注销。

## 单元测试覆盖

| 测试文件                                              | 验证重点                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/micro-frontend/tests/native-realm.test.ts`  | 将 `env.ts` 与 `data.ts` 放入模拟 `with(sandboxGlobal)` Proxy 嵌套上下文中运行，验证 `nativeWindow` 逃逸与 `qt_global_data` 仅写入原生 `window` 而不泄露到沙箱对象 |
| `packages/micro-frontend/tests/global-bridge.test.ts` | 验证 `setGlobalData` / `getGlobalData` 读写以及 `publishEvent` / `subscribeEvent` 跨调用收发与取消订阅                                                             |
