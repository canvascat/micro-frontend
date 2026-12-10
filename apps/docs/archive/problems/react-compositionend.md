# react `compositionend` 事件未触发问题

## 问题

采用 `window` 代理后，搜索输入组件里输入中文拼音时存在问题。React 的 `onCompositionEnd` 事件未触发，`onCompositionStart` 事件触发的 `nativeEvent` 是 `keydown` 事件，而非 `compositionstart` 事件。

## 问题原因

排查原因为 React 内部做了 `'CompositionEvent' in window` 的判断，如果支持 `CompositionEvent` 那么用 composition 原生事件监听，否则采用降级方案，也就是 `keydown` / `keyup` 等事件，从而导致触发的时机不对。

## 解决方法

解决方案为代理 `window` 时，`has` 方法中加入 `key in window` 的判断，让代理 `window` 支持所有 `window` 原生的内容。

## 代码对应

沙箱 Membrane（`sandbox/core/membrane`）对 `proxyWindow` 的 `has` 需覆盖原生 `window` 上的构造函数/事件名。`CompositionEvent in proxyWindow` 为 `true` 时，React 才会走原生 `composition` 事件，而不是 `keydown` / `keyup` 降级。同类「`has` 不完整」也会放大开发环境卡顿，见 [开发环境卡顿](./dev-jank) 与 `makeEvaluateFactory` 的预解构优化。
