# 快速开始

## 安装

在仓库根目录执行：

```bash
vp install
```

## 启动验证台

```bash
vp run dev
```

- 主应用：`http://localhost:5173/`
- 基础子应用：`http://localhost:5174/`（路由 `/app/basic`）
- React 子应用：`http://localhost:5175/`（路由 `/app/react`）
- Vue 子应用：`http://localhost:5176/`（路由 `/app/vue`）
- 本文档站：`http://localhost:5177/`

打开主应用后，通过侧边栏切换示例子应用；「文档」会在新标签打开本站。

## 复现 GitHub Pages base

```bash
vp run dev:pages
```

主应用会以 `/micro-frontend/` 为 `BASE_URL`，子应用入口使用相对路径。文档站本地仍建议直接访问 `http://localhost:5177/`（生产环境挂在 `/micro-frontend/docs/`）。
