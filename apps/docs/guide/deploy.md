# GitHub Pages 部署

## 站点结构

推送 `main` 后，Actions 执行 `pnpm run build:pages`，输出到 `site/`：

- `/`：主应用验证台
- `/subapp/`、`/subapp-react/`、`/subapp-vue/`：示例子应用
- `/docs/`：VitePress 文档站
- `404.html`：history 路由回退（复制自主应用 `index.html`）

线上地址：`https://canvascat.github.io/micro-frontend/`  
文档站：`https://canvascat.github.io/micro-frontend/docs/`

## 本地组装

```bash
vp run build:pages
```

关键环境变量：

- `PAGES_BASE`（默认 `/micro-frontend/`）
- `VITE_SUBAPP_*` 子应用 HTML 入口
- `VITE_DOCS_URL` 文档站地址（默认 `${PAGES_BASE}docs/`）

## 注意

主应用与示例子应用的路径、子应用 `APP_BASENAME`、资源 `publicPath` 都必须带同一 `PAGES_BASE`，否则会出现错误的资源地址或路由无法激活。
