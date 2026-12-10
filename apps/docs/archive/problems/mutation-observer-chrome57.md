# chrome57 下 `MutationObserver` 报错

## 问题

在 Chrome 57 版本下，主应用加载子应用时报错：`MutationObserver.observe` 的第一个参数节点不是 `Node`。

## 解决

该问题产生的原因同样是 `document` 被重写导致的，App 内部访问到的 `document` 实际上是一个 `Proxy` 对象，导致 `observe` 函数报错。

解决方案：将 `MutationObserver.prototype.observe` 进行重写，判断监听的元素是否是 `proxyDocument`。如果是的话，将其代理到 `nativeDocument`。

```ts
const nativeMutationObserverObserveFn = MutationObserver.prototype.observe;

const observe = function observe(
  this: MutationObserver,
  target: Node | typeof Proxy,
  options: MutationObserverInit,
) {
  const realTarget = isProxyDocument(target) ? globalEnv.rawDocument : target;
  return nativeMutationObserverObserveFn.call(this, realTarget, options);
};

MutationObserver.prototype.observe = observe;
```
