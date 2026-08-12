# 注册与加载

```ts
const runtime = new MicroFrontend(".micro-app-container");

runtime.registerApp({
  name: "subapp-basic",
  route: (location) => location.pathname.startsWith("/app/basic"),
  url: "http://localhost:5174/",
  loading: (show) => {
    document.body.toggleAttribute("data-loading", show);
  },
  error: (error) => {
    console.error("子应用加载失败", error);
  },
});

runtime.start();
```

- `name` 在当前页面中必须唯一。
- `route` 可为字符串或 `(location) => boolean`。
- `url` 必须是子应用 **HTML 入口**；相对路径会按当前页 `location.href` 解析为绝对 URL。
- 跨域时子应用开发服务需允许主应用拉取 HTML / CSS / JS（示例子应用的 `rspack serve` 已加 CORS 头）。

HTML 中的外部脚本、stylesheet 与 CSS `url(...)` 相对路径都会以子应用资源地址为基准解析。
