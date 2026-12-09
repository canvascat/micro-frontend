# 工作区说明

## 包与应用

| 路径                      | 说明                                               |
| ------------------------- | -------------------------------------------------- |
| `packages/micro-frontend` | 可发布的微前端运行时                               |
| `apps/host-basic`         | 主应用验证台（history 路由）                       |
| `apps/subapp-basic`       | 原生 TypeScript 子应用（Rspack IIFE）              |
| `apps/subapp-react`       | React + React Router 示例子应用                    |
| `apps/subapp-vue`         | Vue 3 + Vue Router 示例子应用                      |
| `apps/docs`               | VitePress 文档站（本站，独立站点而非 IIFE 子应用） |

## 子应用约定

运行时通过 **HTML 入口** 拉取子应用，并在沙箱中执行**经典脚本**。因此示例子应用使用 Rspack 产出 IIFE，而不是把 Vite ESM 开发入口直接交给运行时。

React / Vue 子应用内部使用 Memory 路由，并把浏览器 URL 同步到各自 basename（如 `/app/react`），避免离开子应用时框架路由器 `replaceState` 抢占主应用地址栏。

## 文档站定位

文档站是同仓独立站点：本地单独端口，Pages 部署到 `docs/` 目录。它不走 `MicroFrontend.registerApp`，避免 VitePress ESM 与 IIFE 加载模型冲突。

站点内容分为四个栏目：

- **指南**（`/guide/`）：本地启动、工作区结构与 GitHub Pages 部署。
- **架构 Wiki**（`/wiki/`）：围绕 `packages/micro-frontend` 源码的模块架构、Mermaid 图解与源码索引。
- **API 参考**（`/runtime/`）：面向接入方的公共 API 契约与使用示例。
- **实践笔记**（`/archive/`）：历史技术方案、排查过程与问题案例归档。
