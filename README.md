# 微前端运行时工作区

本仓库是基于 Vite+ 的 monorepo，包含可发布的 `micro-frontend` 运行时包，以及一组用于验证 HTML 入口加载、Shadow DOM 隔离、生命周期和主子应用通信的最小示例。

## 工作区内容

- [`packages/micro-frontend`](packages/micro-frontend)：微前端运行时和单元测试，公共 API 见[包使用说明](packages/micro-frontend/README.md)。
- [`apps/host-basic`](apps/host-basic)：主应用验证台，负责注册子应用、路由激活、共享资料和事件日志。
- [`apps/subapp-basic`](apps/subapp-basic)：通过完整 HTML 入口加载的子应用，提供 `micro-app` 生命周期。
- [设计规范](docs/superpowers/specs/2026-07-13-micro-frontend-runtime-design.md)：运行时职责、公共 API 与架构约束。
- [实施计划](docs/superpowers/plans/2026-07-13-micro-frontend-runtime.md)：按任务拆分的实现和验证步骤。
- [微前端拆包计划](doc/micro-frontend-plan.md)：拆包背景、当前进度与后续迁移边界。

## 环境准备

项目统一使用 Vite+，需要 Node.js 22.18.0 或更高版本，并由全局 `vp` CLI 管理运行时和依赖。首次进入工作区或拉取依赖变更后运行：

```powershell
vp install
```

## 本地开发

运行以下命令会先构建 `micro-frontend` 包，再并行启动主应用 Vite 开发服务与子应用 Rspack 开发服务：

```powershell
vp run dev
```

服务地址固定为：

- 主应用：`http://localhost:5173/`
- 子应用 HTML 入口：`http://localhost:5174/`

主应用由 Vite 提供开发服务；子应用由 Rspack（`rspack serve`）在开发期直接提供经典 IIFE HTML 入口，无需预先构建产物再预览。打开主应用后，通过 `#/` 查看主应用首页，通过 `#/app/basic` 加载基础子应用。主应用（Vite）端口使用 `strictPort`；子应用（Rspack）端口在 `rspack.config.ts` 中固定为 `5174`。两侧端口一旦被占用都会直接报错退出，不会自动切换到其他端口，避免主子应用地址悄然变化。

若要本地复现 GitHub Pages 的相对 base 路径（`/micro-frontend/` + `/micro-frontend/subapp/`），使用：

```powershell
vp run dev:pages
```

然后打开 `http://localhost:5173/micro-frontend/#/app/basic`。主应用会把 `/micro-frontend/subapp` 代理到 `5174`，子应用入口与 Pages 一样使用站点相对路径。

> **注意（CORS）**：`rspack preview`（预览已构建产物）不会附带 `Access-Control-Allow-Origin` 等 CORS 响应头，这是 Rspack CLI 的已知限制——只有 `rspack serve` 才会应用 `rspack.config.ts` 里配置的 `devServer.headers`。因此主子应用跨域联调请使用 `rspack serve`（即 `vp run dev`），不要单独依赖 `rspack preview` 验证跨域加载效果。

## 部署到 GitHub Pages

仓库通过 GitHub Actions 将主应用与子应用组装为同域静态站点并发布到 Pages：

- 站点根：`https://canvascat.github.io/micro-frontend/`
- 子应用：`https://canvascat.github.io/micro-frontend/subapp/`

本地可复现同样产物：

```powershell
vp run build:pages
```

默认 `PAGES_BASE=/micro-frontend/`、`VITE_SUBAPP_URL=/micro-frontend/subapp/`。构建结果在 `site/`。首次启用需在仓库 Settings → Pages → Source 选择 **GitHub Actions**。

推送到 `main` 或手动运行 workflow `Deploy GitHub Pages` 即可发布。

## 完整验证

提交前运行工作区完整验收：

```powershell
vp run ready
```

`ready` 会依次执行 `vp check`、各工作区测试和递归构建。需要拆分定位问题时，可分别运行：

```powershell
vp check
vp test
vp run -r build
```

其中 `vp check` 覆盖格式、Lint 和 TypeScript 检查，`vp test` 执行运行时与配置测试，递归构建会验证运行时包、主应用和子应用产物。
