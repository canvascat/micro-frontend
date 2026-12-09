# 通信

通信能力基于真实宿主 `window`（原生 Realm）实现，即使代码运行在多层 `with(proxy)` 沙箱内也能安全互通。详细实现见 [跨沙箱通信与原生 Realm](/wiki/global-bridge)。

## 共享数据

适合保存双方按 key 读取的当前状态快照（非响应式）：

```ts
import { getGlobalData, setGlobalData } from "micro-frontend";

setGlobalData("demo.profile", { name: "林川", role: "平台工程师" });
const profile = getGlobalData<{ name: string; role: string }>("demo.profile");
```

## 全局事件

适合一次性增量通知。`subscribeEvent()` 直接监听原生 `window` 的 `CustomEvent`，返回的 `unsubscribe` **必须在子应用 `unmount()` 时调用**：

```ts
import { publishEvent, subscribeEvent } from "micro-frontend";

const unsubscribe = subscribeEvent<{ text: string }>("demo.message", (message) => {
  console.log(message?.text);
});

publishEvent("demo.message", { text: "状态已更新" });
unsubscribe();
```

::: tip 配合使用建议
事件总线不保存历史消息。推荐更新数据时同时调用 `setGlobalData()` 与 `publishEvent()`，而子应用在每次 `mount()` 时先通过 `getGlobalData()` 读取最新状态，再订阅后续事件。
:::
