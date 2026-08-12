# 微前端

> 实现说明已写在正文（对照 host-sdk）；仓库链接仅供深入源码时选用。

## 怎么读

1. 先看 [技术方案](./tech-solution)、[说明文档](./overview) 建立背景与目标。
2. 再看 [实现原理](./implementation)（含路由 / html-entry / Shadow / 沙箱 / document 代理的代码说明）。
3. 改造落地看 [方案一修改清单](./migration-plan1)、[微前端变动](./api-changes)。
4. 排障看 [问题记录](./problems/) 与内存两篇。

## 文档索引

### 方案与说明

| 文档                                | 说明                                       |
| ----------------------------------- | ------------------------------------------ |
| [微前端优势](./advantages)          | 技术栈无关、独立部署、增量升级、独立运行时 |
| [微前端技术方案](./tech-solution)   | 背景、目标、隔离方案比较、方案一/二取舍    |
| [微前端说明文档](./overview)        | 改造动机、Shadow + proxy 说明、影响范围    |
| [方案二的约束](./plan2-constraints) | scoped / namespace / 共享路由约束          |

### 实现与改造

| 文档                                      | 说明                                             |
| ----------------------------------------- | ------------------------------------------------ |
| [微前端实现原理](./implementation)        | 主链路；文中穿插 host-sdk 代码说明               |
| [微前端修改（方案一）](./migration-plan1) | Base / Shared / Widget / App / Platform 改造清单 |
| [微前端变动](./api-changes)               | 沙箱驻留后的接口变化 + 代码对应                  |

### 内存

| 文档                                         | 说明                                |
| -------------------------------------------- | ----------------------------------- |
| [微前端内存泄露排查](./memory-investigation) | 切换 / 刷新 / Widget 排查过程与结论 |
| [内存泄露问题](./memory-issues)              | 现象、与 qiankun 对比、测试记录     |

### 问题与测试

| 文档                           | 说明                                          |
| ------------------------------ | --------------------------------------------- |
| [问题记录](./problems/)        | 子树索引（Proxy / Shadow / 资源 / Widget 等） |
| [微前端测试用例](./test-cases) | Demo 与场景链接                               |

## 实现一句话

`MicroFrontend`（single-spa）→ `MicroApp.load`（`html-loader` + Shadow Root + `createSandboxContainer`）→ `makeEvaluateFactory` 执行 JS → App 自管 `mount/unmount`，沙箱 `unmount` 只 inactive、不 dispose。
