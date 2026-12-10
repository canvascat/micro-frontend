# 应用来回切换出现多次发送重复请求的问题

## 问题

应用切换后，监听的事件并未清理干净，导致切回来时重复请求。

## 问题原因

- 应用来回切换时，React 应用未卸载干净。当再次切换回来时，React 应用仍旧在内存中渲染、发送请求等。
- 最终的原因定位到 `history` 库，由于子应用使用了 `history` 库，该库里面不是通过 `window.addEventListener` 而是通过 `document.defaultView.addEventListener`，导致事件劫持失败。

## 解决方案

- 将 `document.defaultView` 代理到 `proxyWindow` 上，让其监听的事件能被劫持。

## 代码对应

`sandbox/patchers/document/proxy-document.ts` 中 Proxy `get`：

```ts
if (propKey === "defaultView") return proxyWindow ?? nativeWindow;
```

这样 `history` 库内部的 `document.defaultView.addEventListener` 实际打到沙箱 `window`，可被 `patchers/window` 收集；`unmount` 时随 mounting frees 清掉，避免切回 App 时监听叠加、重复请求。
