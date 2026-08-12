# 问题记录

> 父主题：[微前端](../)

以下为问题条目索引。部分条目末尾有「代码对应」，指向 `host-sdk` 中的修复点。

## Proxy / 事件 / 生命周期

| 文档                                                      | 要点                                 |
| --------------------------------------------------------- | ------------------------------------ |
| [App 嵌套代理报错](./nested-proxy-error)                  | 多层 proxyWindow 拍平                |
| [UiEvent view 指向代理 window](./uievent-view-proxy)      | MouseEvent.view 必须是真实 Window    |
| [chrome57 MutationObserver](./mutation-observer-chrome57) | proxyDocument 映射 native            |
| [react compositionend](./react-compositionend)            | proxy `has` 覆盖原生能力             |
| [切换重复请求](./duplicate-requests)                      | `document.defaultView` → proxyWindow |
| [开发环境卡顿](./dev-jank)                                | `has`/`get` 过频；预解构优化         |

## Shadow DOM / 事件目标

| 文档                                             | 要点                            |
| ------------------------------------------------ | ------------------------------- |
| [shadowDOM e.target](./shadow-event-target)      | `composedPath()[0]` 改写 target |
| [shadow DOM 拖拽库](./shadow-dnd)                | target / documentElement        |
| [scroll-into-view-if-needed](./scroll-into-view) | 代理 `parentNode`               |
| [测试查不到 shadow 内节点](./test-shadow-query)  | pierce / Playwright             |
| [截屏 fixed 层级](./screenshot-fixed-zindex)     | html2canvas 栈上下文            |

## 资源路径 / 调试

| 文档                                       | 要点                          |
| ------------------------------------------ | ----------------------------- |
| [背景图片地址错误](./background-image-url) | `resolveCssRelativePath`      |
| [require 图片路径](./require-image-path)   | 代理 currentScript / scripts  |
| [svg-sprite-loader](./svg-sprite-loader)   | `__SVG_SPRITE__` intrinsic    |
| [sourcemap 失效](./sourcemap)              | sourceURL / sourceMappingURL  |
| [开发调试问题](./dev-debug)                | baseURL / locale / Widget API |

## Widget

| 文档                                     | 要点                |
| ---------------------------------------- | ------------------- |
| [多 widget 卡顿](./multi-widget-jank)    | 请求去重 + 异步执行 |
| [widget 偶发白屏](./widget-white-screen) | 卸载后异步写失败    |
