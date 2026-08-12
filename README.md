# 微前端运行时工作区

本仓库是基于 Vite+ 的 monorepo，包含可发布的 `micro-frontend` 运行时包，以及一组用于验证 HTML 入口加载、Shadow DOM 隔离、生命周期和主子应用通信的最小示例。

## 工作区内容

- [`packages/micro-frontend`](packages/micro-frontend)：微前端运行时和单元测试，公共 API 见[包使用说明](packages/micro-frontend/README.md)。
- [`apps/host-basic`](apps/host-basic)：主应用验证台（history 路由），负责注册子应用、共享资料和事件日志。
- [`apps/subapp-basic`](apps/subapp-basic)：原生 TypeScript 子应用。
- [`apps/subapp-react`](apps/subapp-react)：React + React Router（history）子应用，Rspack IIFE。
- [`apps/subapp-vue`](apps/subapp-vue)：Vue 3 + Vue Router（history）子应用，Rspack IIFE。
- [`apps/docs`](apps/docs)：VitePress 文档站（独立站点，非 IIFE 子应用）。

## 环境准备

```powershell
vp install
```

## 本地开发

```powershell
vp run dev
```

- 主应用：`http://localhost:5173/`
- 基础子应用：`http://localhost:5174/`（路由 `/app/basic`）
- React 子应用：`http://localhost:5175/`（路由 `/app/react`，二级 `/detail`）
- Vue 子应用：`http://localhost:5176/`（路由 `/app/vue`，二级 `/about`）
- 文档站：`http://localhost:5177/`

主应用与示例子应用均使用 **history** 模式。打开主应用后通过侧边栏切换；「文档」在新标签打开文档站。

复现 GitHub Pages 相对 base：

```powershell
vp run dev:pages
```

打开 `http://localhost:5173/micro-frontend/app/basic`（以及 `/app/react`、`/app/vue`）。

## 部署到 GitHub Pages

- 站点：`https://canvascat.github.io/micro-frontend/`
- 文档：`https://canvascat.github.io/micro-frontend/docs/`
- 子应用目录：`subapp/`、`subapp-react/`、`subapp-vue/`

```powershell
vp run build:pages
```

推送 `main` 后由 Actions 发布。history 回退通过生成 `404.html` 处理。

## 完整验证

```powershell
vp run ready
```
