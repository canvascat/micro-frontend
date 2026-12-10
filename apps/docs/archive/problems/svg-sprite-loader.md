# `svg-sprite-loader` 节点挂载问题

## 问题

即使 `window` 隔离后，App 的 `svg-sprite-loader` 还是会将 SVG 节点挂载到 `body` 上，不符合预期。

## 问题原因

排查后发现，主应用中 `svg-sprite-loader` 会在 `window` 上设置一个 `__SVG_SPRITE__` 变量，然后将挂载节点设置为 `body`。

当子应用执行时，发现 `window` 上有 `__SVG_SPRITE__` 变量，就会直接使用主应用中设置的挂载节点。

## 解决方案

以上问题出现的原因是，主应用在 `window` 上设置了一个变量，但是子应用能访问这个变量。理论上两者应该是隔离的，各自维护各自的状态。

目前解决方案是，在 `window` 代理时将 `__SVG_SPRITE__` 作为沙箱私有 intrinsic 处理，让子应用无法访问主应用的这个变量。

## 代码对应

`micro-app.ts` 的 `patchSandbox` 给沙箱加 intrinsic，读写都落在 App 自己的闭包变量上，而不是原生 `window.__SVG_SPRITE__`：

```ts
sandbox.addIntrinsics({
  __SVG_SPRITE__: {
    get() {
      return hasSvgScript;
    },
    set(value) {
      hasSvgScript = value;
      return true;
    },
  },
});
```
