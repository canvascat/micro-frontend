# 通信

## 共享数据

适合保存双方按 key 读取的当前值：

```ts
setGlobalData("demo.profile", { name: "林川", role: "平台工程师" });
const profile = getGlobalData<{ name: string; role: string }>("demo.profile");
```

## 事件

适合一次性通知。`subscribeEvent()` 返回的 `unsubscribe` 必须在卸载时调用：

```ts
const unsubscribe = subscribeEvent<{ text: string }>("demo.message", (message) => {
  console.log(message?.text);
});

publishEvent("demo.message", { text: "状态已更新" });
unsubscribe();
```

事件总线不保存历史；重新进入的子应用应先靠 `getGlobalData()` 读最新状态。
