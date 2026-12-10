# 微前端实践笔记

::: info 归档说明
本栏目保存了微前端运行时设计前期的方案论证、内存排查与常见兼容性问题记录。若想了解当前仓库 `packages/micro-frontend` 的最新架构设计与源码索引，请前往 [架构 Wiki](/wiki/)。
:::

## 怎么读

1. 先看 [技术方案](./tech-solution)、[说明文档](./overview) 建立背景与隔离目标。
2. 再看 [实现原理](./implementation)（含路由 / html-entry / Shadow DOM / 沙箱 / `document` 代理的代码说明）。
3. 排障看 [问题记录](./problems/) 与内存两篇。

## 文档索引

### 方案与说明

| 文档                                | 说明                                       |
| ----------------------------------- | ------------------------------------------ |
| [微前端优势](./advantages)          | 技术栈无关、独立部署、增量升级、独立运行时 |
| [微前端技术方案](./tech-solution)   | 背景、目标、隔离方案比较、方案一/二取舍    |
| [微前端说明文档](./overview)        | 改造动机、Shadow + Proxy 说明、影响范围    |
| [方案二的约束](./plan2-constraints) | `scoped` / `namespace` / 共享路由约束      |

### 实现与内存

| 文档                                         | 说明                                 |
| -------------------------------------------- | ------------------------------------ |
| [微前端实现原理](./implementation)           | 主链路与沙箱隔离原理                 |
| [微前端内存泄露排查](./memory-investigation) | 切换 / 刷新 / 多微组件排查过程与结论 |
| [内存泄露问题](./memory-issues)              | 现象、与 qiankun 对比、测试记录      |

### 问题记录

| 文档                    | 说明                                         |
| ----------------------- | -------------------------------------------- |
| [问题记录](./problems/) | 子树索引（Proxy / Shadow / 资源 / 微组件等） |

## 实现一句话

`MicroFrontend`（single-spa）→ `MicroApp.load`（`html-loader` + Shadow Root + `createSandboxContainer`）→ `makeEvaluateFactory` 执行 JS → App 自管 `mount`/`unmount`，沙箱 `unmount` 只 inactive、不 `dispose`。
