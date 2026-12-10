# require() 引入图片路径错误问题

## 问题背景

子应用中通过 `require()` 方法引入图片，但是在主应用加载该子应用后，发现图片的引入路径错误，变成了相对于主应用的路径。

## 问题原因

```js{12}
(() => {
  var e;
  r.g.importScripts && (e = r.g.location + "");
  var t = r.g.document;
  if (!e && t && (t.currentScript && (e = t.currentScript.src), !e)) {
    var n = t.getElementsByTagName("script");
    n.length && (e = n[n.length - 1].src);
  }
  if (!e)
    throw new Error("Automatic publicPath is not supported in this browser");
  e = e.replace(/#.*$/, "").replace(/\?.*$/, "").replace(/\/[^\/]+$/, "/");
  r.p = e + "../";
})();
```

通过断点发现，webpack 中设置 `publicPath: 'auto'` 的时候，`publicPath` 的相对路径是根据 `script` 标签的路径来的。

1. 判断是否是 `importScripts`，如果是的话，那么相对于 `window.location`
2. 判断是否有 `currentScript`，如果 `currentScript` 存在，那么当前执行的 JS 的相对路径是相对于 `currentScript.src`
3. 如果没有 `currentScript`，那么相对路径降级为 `script` 标签的 `src`

在现有的微前端中：

1. 由于 `script` 通过 `eval` 执行，因此 `currentScript` 一直为空。
2. 由于获取的 `scripts` 通过 `script` 执行，DOM 中不存在 `scripts`，因此将其代理到了根应用的 `scripts`，导致最终取得的 `src` 是相对于根应用的路径。

## 解决方法

1. 代理 `currentScript`：`eval` 执行前指向当前 `script`，执行完后，将 `currentScript` 置为 `null`。
2. 代理 `scripts`：`eval` 执行时记录当前 `script` 节点，访问 `document.scripts` 时返回当前应用的 `scripts` 节点。

## 代码对应

`micro-app.ts` 加载脚本时把真实 `url` 记在 `scriptNode.dataset.src`，并挂到 native `body`；`proxy-document.ts` 对 `currentScript` / `scripts` 的 `get` 会走到 `patchers/document/proxy/current-script.ts`（`getScripts` / `resolveScript`），从而让 webpack `publicPath: 'auto'` 相对子应用资源目录，而不是主应用。
