# 微前端运行时工作区

本仓库用于开发和发布拆分后的微前端运行时。当前阶段已经建立 Vite+ monorepo 配置基线，但尚未加入运行时源码和测试。

## 工作区内容

- [`packages/micro-frontend`](packages/micro-frontend)：可发布的 `micro-frontend` 包。目前仅包含包清单、TypeScript 配置和 Vite+ 配置。
- [设计规范](docs/superpowers/specs/2026-07-13-micro-frontend-runtime-design.md)：运行时职责、公共 API 与架构约束。
- [实施计划](docs/superpowers/plans/2026-07-13-micro-frontend-runtime.md)：按任务拆分的实现和验证步骤。
- [微前端拆包计划](doc/micro-frontend-plan.md)：现有项目的拆包背景与迁移计划。

## 安装

项目统一使用 Vite+：

```powershell
vp install
```

## 当前阶段验证

配置基线可通过以下命令检查格式、Lint 和类型：

```powershell
vp check
```

## 完整验收

运行时源码和测试落地后，使用以下命令依次执行检查、测试和构建：

```powershell
vp run ready
```

任务 1 的中间态尚无源码和测试，因此该完整验收命令暂时不会通过；根 `ready` 脚本会保留到后续任务完成。
