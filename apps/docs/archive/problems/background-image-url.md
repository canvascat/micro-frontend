# 背景图片地址错误

## 问题

当 App 中通过 CSS 设置背景图片时：

```css
background-image: url(../images/20230919-1841447….jpg);
```

在主应用中加载子应用时，发现此处的相对路径是相对于主应用，而非子应用，导致资源找不到。

## 分析

1. [https://developer.mozilla.org/en-US/docs/Web/CSS/url](https://developer.mozilla.org/en-US/docs/Web/CSS/url)
2. `url` 的相对路径是根据加载该资源的路径来的：
   - 当用 `link` 加载 CSS，那么 CSS 里的 `url` 是相对于 `link` 的路径的。
   - 当用 `style` 加载 CSS，那么 CSS 里的 `url` 是相对于包含这个 `style` 标签的 `html` 路径的。

主应用加载子应用时，会将子应用 `html` 中的 `link` 转换为 `style`，因为不转换的话 `link` 不在 `head` 中，会导致样式晚于 DOM 加载完成，产生闪烁。
但是将 `link` 转换为 `style` 后，会发现 `style` 中 `url('../xxx')` 相对路径产生问题，因此，需要解决这个相对路径问题。

## 解决方法

1. 对于 `link` 标签
   - 如果是正常使用 `href`，不进行处理
   - 如果是 `fetch` 后改为 `style` 标签，那么需要纠正 `url` 地址，以 `href` 为相对路径。
2. 对于 `style` 标签
   - 纠正 `url` 地址，以 `window.location.href` 为相对地址。

## 类似 issue

- [https://github.com/micro-zoe/micro-app/issues/774](https://github.com/micro-zoe/micro-app/issues/774)

## 代码对应

`html-loader` 拉 CSS 后统一走 `resolveCssRelativePath`（`sandbox/shared/document/css-path.ts`）：

- `loadLinks`：`base` 为该 CSS 文件的绝对 `href`，`url(...)` 相对 CSS 文件解析
- `loadStyles`：`src` 为空，相对 App 的 `html` `url` 解析

改写用正则匹配非 `data:` 的 `url()`，再 `new URL(url, baseUrl).href` 拼绝对地址。详见 [实现原理 · 样式隔离](../implementation#shadowdom-隔离样式的实现)。
