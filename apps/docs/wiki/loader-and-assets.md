# HTML 加载与资源转译

`packages/micro-frontend` 的资源链路分为两个阶段：**首次入口加载**（`src/loader/`）负责抓取与改写子应用 HTML 及其静态资源；**运行期动态转译**（`src/sandbox/shared/assets-transpiler/`）负责拦截子应用执行期动态插入 DOM 的 `<script>` 与 `<link>`。

## 阶段一：HTML 入口加载流水线

```mermaid
flowchart LR
  Url["入口 url (支持相对路径)"] -->|"new URL(url, nativeLocation.href)"| AbsUrl["absoluteUrl"]
  AbsUrl -->|"fetchText(..., { cache: 'no-store' })"| Html["htmlStr"]
  Html -->|"wrapElement(htmlStr, 'html')"| DomTree["临时 HTML DOM"]
  DomTree --> Styles["提取 style 标签"]
  DomTree --> Links["提取 link 标签"]
  DomTree --> Scripts["提取 script 标签"]
  DomTree -->|"移除 body 内 SCRIPT 后克隆"| AppRoot["appRoot (<app-html>/<app-head>/<app-body>)"]
  Styles -->|"resolveCssRelativePath(base=absoluteUrl)"| StyleAssets["Asset[]"]
  Links -->|"fetchText + resolveCssRelativePath(base=href)"| LinkAssets["Asset[]"]
  Scripts -->|"内联 code / 外链 fetchText"| ScriptAssets["Asset[]"]
```

> 源码索引：`packages/micro-frontend/src/loader/html-loader.ts:L19-L117`、`packages/micro-frontend/src/loader/fetch-text.ts:L1-L16`

### 关键实现细节

1. **相对入口 URL 解析**（`src/loader/html-loader.ts:L87-L90`）：
   传入如 `/micro-frontend/subapp/` 的站点相对路径时，先以 `nativeLocation.href` 为基址构造绝对 `URL`，确保部署在 GitHub Pages 等子路径下不会触发 `Invalid base URL`。
2. **统一文本抓取与错误上下文**（`src/loader/fetch-text.ts:L1-L16`）：
   `fetchText(url, resource, init)` 统一处理网络异常与非 `2xx` 响应状态码，抛出包含资源类别（`"HTML" | "样式表" | "脚本"`）及完整 URL 的错误。HTML 请求显式禁用缓存（`{ cache: "no-store" }`）。
3. **CSS `url(...)` 相对路径改写**（`src/sandbox/shared/document/css-path.ts:L1-L23`）：
   子应用样式挂载在主应用页面中后，相对 `url(...)` 默认会按主应用 URL 解析。`resolveCssRelativePath(code, src, base)` 使用正则匹配非 `data:` 的 `url(...)`，对 `<style>` 以子应用 HTML 地址为基准、对外链 `<link>` 以样式表自身 `href` 为基准，全部改写为完整绝对 URL。
4. **自定义 HTML 骨架模板**（`src/loader/html-loader.ts:L64-L81`、`src/sandbox/shared/document/dom.ts:L1-L12`）：
   `createAppRoot` 基于 `createHtmlTemplate` 构造 `<app-html><app-head></app-head><app-body></app-body></app-html>`，将原 `<body>` 中除 `SCRIPT` 外的子节点深克隆进 `<app-body>`，避免浏览器在插入 Shadow DOM 时自动原生执行脚本。

## 阶段二：运行期动态资源转译

当子应用通过 `document.head.appendChild` 或 `document.body.appendChild` 动态插入异步 chunk 脚本或样式表时，`ProxyDocument` 会调用 `nodeTransformer`（即 `transpileAssets`）对节点进行模式判定与改写。

```mermaid
flowchart TD
  Node["动态插入的 DOM 节点"] -->|"tagName === 'LINK'"| Link["transpileLink"]
  Node -->|"tagName === 'SCRIPT'"| Script["transpileScript -> preTranspile"]
  Link -->|"命中 moduleResolver"| LinkReuse["createReusingObjectUrl('text/css')"]
  Link -->|"未命中"| LinkAbs["转绝对 href; 若 rel=preload 且 as=script 在沙箱中改 as=fetch"]

  Script -->|"有 src 且命中 moduleResolver"| SReuse["REUSED_DEP(_IN_SANDBOX): 复用空 Blob 占位"]
  Script -->|"有 src 且处于沙箱"| SRemote["REMOTE_ASSETS_IN_SANDBOX"]
  Script -->|"无 src 且为有效 JS 类型且处于沙箱"| SInline["INLINE_CODE_IN_SANDBOX: makeEvaluateFactory 改写 textContent"]
  Script -->|"无沙箱外链或非 JS 脚本"| SPass["REMOTE_ASSETS / NONE: 仅修正 src"]

  SRemote --> Step1["移除 src 并存为 dataset.src, 移除 data-webpack"]
  Step1 --> Step2["fetch(src, { credentials, priority })"]
  Step2 --> Step3["syncMode 通过 prepareDeferredQueue 串行等待前序脚本"]
  Step3 --> Step4["前置 q:bse 事件脚本 + makeEvaluateFactory 生成 Blob URL"]
  Step4 --> Step5["q:bse 触发时 revokeObjectURL 并还原 s.src 与 dataset.consumed"]
```

> 源码索引：`packages/micro-frontend/src/sandbox/shared/assets-transpiler/index.ts:L12-L45`、`script.ts:L24-L229`、`link.ts:L11-L135`

### `transpileScript` 的核心设计

- **避免 Webpack 跳过重载**（`script.ts:L80`）：移除 `data-webpack` 属性，防止多次加载同一微应用时 Webpack 运行时误判脚本已存在而跳过执行。
- **有效脚本类型白名单**（`util.ts:L28-L37`）：`isValidJavaScriptType` 允许空 `type`、`"text/javascript"`、`"module"`、`"application/javascript"`、`"text/ecmascript"`、`"application/ecmascript"`，跳过 JSON/模板脚本。
- **同步动态脚本保序**（`script.ts:L118-L126`、`deferred-queue/index.ts:L3-L24`）：
  对非 `async` 的动态外链脚本，`getOverwrittenAppendChildOrInsertBefore` 通过 `prepareDeferredQueue` 在 `dynamicExternalSyncScriptDeferredList` 上串联 `Deferred` 链。当前脚本虽然异步通过 `fetch` 拉取源码，但会等待 `prevScriptTranspiledDeferred.promise` 完成后再设置 `script.src = BlobURL`，保证与浏览器原生同步插入顺序一致，并在完成后从队列移除以防内存泄漏。
- **`q:bse` 执行前 `src` 还原**（`script.ts:L111-L146`）：
  为了在代码执行时既能跑在沙箱包装后的 `Blob` 中，又能让业务代码（如通过 `document.currentScript.src` 计算相对路径）读到原始 `src`，转译器在包裹代码头部注入派发 `q:bse` `CustomEvent` 的自执行片段；宿主监听器收到事件后立即 `URL.revokeObjectURL` 并把 `s.src` 还原为真实地址。

### `transpileLink` 与 Preload 兼容

- **绝对路径规范化**（`link.ts:L122-L130`）：对带有 `href` 属性的 `<link>` 使用 `getEntireUrl(hrefAttribute, baseURI)` 改写为绝对地址。
- **Preload 缓存匹配修正**（`link.ts:L37-L68`）：当 `<link rel="preload" as="script">` 对应资源将在沙箱中改由 `fetch()` 拉取时，`postProcessPreloadLink` 将 `link.as` 调整为 `"fetch"`，避免因凭证/请求模式不一致导致浏览器预加载缓存失效。

## 扩展点与共享 Fetch 工具

| 模块                 | 机制说明                                                                                            | 当前状态                                           | 源码位置                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| `moduleResolver`     | 接收完整资源 URL 返回 `{ url, version }`，命中后生成空 Blob URL（`memoize` 缓存）并跳过重复执行     | 默认返回 `undefined`，预留复用扩展位               | `src/sandbox/shared/module-resolver/index.ts:L5-L8`               |
| `LRUCache`           | 基于 `Map` 插入顺序实现的轻量 LRU 缓存（读取刷新、超容淘汰最旧键）                                  | 被 `wrapFetchWithCache` 使用                       | `src/sandbox/shared/fetch-utils/mini-lru-cache.ts:L1-L33`         |
| `wrapFetchWithCache` | 包装 `fetch`，内置容量 50 的全局单例 `LRUCache`，自动 `res.clone()` 并在异常或非 `2xx/3xx` 时删缓存 | 工具已就绪；`MicroApp` 当前直接传递 `window.fetch` | `src/sandbox/shared/fetch-utils/wrap-fetch-with-cache.ts:L18-L53` |
