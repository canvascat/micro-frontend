# qt-base 微前端拆包计划

## 1. 背景

当前微前端能力位于 `qt-base/src/micro-frontend`，对外暴露的核心接口包括：

- `MicroFrontend`
- `MicroAppConfig`
- `defineMicroAppLifecycle()`
- `setGlobalData()` / `getGlobalData()`
- `publishEvent()` / `subscribeEvent()`
- `Sandbox`

现状的问题是：

- 微前端运行时和 `qt-base` 的应用框架能力混在一个包里。
- 想复用微前端能力时，需要连带引入 `qt-base` 的其他内容。
- 缺少专门用于验证运行时协议的最小示例。
- 现有 `platform` / `system` 可以作为真实样本，但不适合作为最小测试场。

因此，建议在当前 workspace 中把微前端部分独立成一个包，并补齐可运行示例。

## 2. 目标

本次拆包的目标是：

1. 将 `qt-base` 中的微前端运行时能力提炼为独立包。
2. 在当前 `micro-frontend` workspace 中承载该包和示例应用。
3. 用最小示例验证主应用注册、子应用加载、挂载、卸载、通信和路由约定。
4. 用接近 `platform` / `system` 的示例验证现有架构能否平滑迁移。
5. 为后续把 `platform`、`system` 迁移到新包提供清晰路径。

### 当前进度（2026-07-13）

当前 workspace 已完成第一阶段可运行闭环：

- `packages/micro-frontend` 已具备独立构建、类型声明和单元测试。
- `apps/host-basic` 与 `apps/subapp-basic` 已能通过固定端口联调。
- 已验证 HTML 入口加载、Shadow DOM 挂载、`micro-app` 生命周期、Hash 路由和相对资源解析。
- 已提供共享数据、双向事件、loading 和 error 状态的可视化验证界面。
- `host-platform-like` 与 `subapp-system-like` 仍属于后续迁移验证范围，不纳入本轮最小运行时交付。

## 3. 非目标

本次不做下面这些事情：

- 不重写现有微前端运行协议。
- 不顺带拆分 `qt-base` 的 `application`、`mvvm`、`core` 全量能力。
- 不在第一阶段就改造 `platform`、`system` 生产代码去直接依赖新包。
- 不把现有 `hash` 路由方案改成 `history` 路由。
- 不先解决所有历史兼容问题再开始拆包。

## 4. 计划落点

建议将正式包和例子都放在当前内层 workspace：

`C:\Users\admin\Documents\workspace\micro-frontend\micro-frontend`

原因：

- 该目录已经是一个 monorepo，天然支持 `apps/*` 和 `packages/*`。
- 可以把新包和例子放在同一工作区内联调。
- 不会污染 `qt-base` 的现有发布结构。
- 方便保留 `platform` / `system` / `qt-base` 作为对照仓库。

当前已落地、并为后续示例保留扩展方向的结构如下：

```text
micro-frontend/
  apps/
    host-basic/
    subapp-basic/
    # 后续：host-platform-like/
    # 后续：subapp-system-like/
  doc/
    micro-frontend-plan.md
  packages/
    micro-frontend/
```

说明：

- `packages/micro-frontend`：正式运行时包。
- `apps/host-basic`、`apps/subapp-basic`：最小可运行示例。
- `apps/host-platform-like`、`apps/subapp-system-like`：贴近当前架构的示例。

## 5. 包边界

### 5.1 第一阶段建议保留的能力

新包第一阶段只承载微前端运行时能力：

- 子应用注册与调度：`MicroFrontend`
- 子应用加载：`MicroApp`
- HTML 入口抓取和资源解析：`loader/*`
- Shadow DOM 挂载
- 沙箱能力：`sandbox/*`
- 全局数据桥：`setGlobalData()` / `getGlobalData()`
- 全局事件桥：`publishEvent()` / `subscribeEvent()`

### 5.2 第一阶段不要带走的能力

下面这些内容不建议一并迁入新包：

- `Application`
- `Starter`
- `Navigator`
- `Storage`
- `Translator`
- `View` / `ViewModel`
- MobX 相关封装
- 业务路由和业务组件能力

结论：新包应该是一个纯运行时包，而不是新的前端框架包。

### 5.3 对外 API 建议

建议先收敛成一套很小的 API 面：

```ts
export { MicroFrontend } from "micro-frontend";
export type { MicroAppConfig } from "micro-frontend";
export {
  defineMicroAppLifecycle,
  setGlobalData,
  getGlobalData,
  publishEvent,
  subscribeEvent,
} from "micro-frontend";
```

`Sandbox` 是否作为正式 API 暴露，建议暂时保守处理：

- 第一种做法：先不暴露，只作为内部实现。
- 第二种做法：暴露但标记为实验性接口。

更推荐第一种，避免后面被内部实现反向绑死。

## 6. 运行契约

拆包时要保持现有运行契约不变，避免示例和真实系统脱节。

当前需要明确写死的契约是：

1. 主应用注册的不是 JS entry，而是子应用 `index.html` 地址。
2. 运行时通过 `fetch` 拉取 HTML，并解析其中的样式和脚本。
3. 子应用需要导出 `mount()` 和 `unmount()`。
4. 子应用资源需要能从其部署地址正确解析。
5. 主子应用之间的共享数据走全局数据池。
6. 主子应用之间的广播通知走全局事件。

这份契约必须在新包 README 和示例代码里体现出来。

## 7. 分阶段计划

### 阶段 0：现状梳理与依赖切边

目标：列清楚哪些代码能直接迁，哪些代码仍然依赖 `qt-base` 其他模块。

主要工作：

1. 盘点 `qt-base/src/micro-frontend` 的源码结构。
2. 标出它对 `qt-base` 其他目录的引用。
3. 区分必须迁移、可内联、可重写的依赖。
4. 形成一份迁移清单。

产出：

- 模块依赖图
- 初版导出 API 清单
- 拆包风险列表

完成标准：

- 能明确回答“新包第一版到底包含什么，不包含什么”。

### 阶段 1：建立包骨架（已完成）

目标：在 workspace 里先把新包和示例应用骨架搭起来。

主要工作：

1. 创建 `packages/micro-frontend`。
2. 配置包的 `package.json`、`tsconfig.json`、构建脚本、测试脚本。
3. 创建 `apps/host-basic` 和 `apps/subapp-basic`。
4. 预留 `apps/host-platform-like` 和 `apps/subapp-system-like`。
5. 配置 workspace 内部依赖引用方式。

产出：

- 可构建的新包骨架
- 可启动的空白示例应用骨架

完成标准：

- `vp run -r build` 能覆盖到新建目录。

### 阶段 2：迁移最小运行时（已完成）

目标：先把最核心的运行时跑起来，不追求一步到位。

主要工作：

1. 迁移 `MicroFrontend` 和 `MicroApp`。
2. 迁移 HTML loader。
3. 迁移全局数据和事件桥。
4. 迁移最小可用沙箱实现。
5. 把对 `qt-base` 非微前端模块的依赖压到最低。

产出：

- 可独立构建的微前端运行时包

完成标准：

- `host-basic` 能成功注册并加载 `subapp-basic`。

### 阶段 3：完成最小示例（已完成）

目标：用最小示例确认新包不是只能编译，而是真的能跑。

`host-basic` 应验证：

- 注册子应用
- 根据路由激活子应用
- 显示加载状态
- 读取和更新全局数据
- 监听和发送全局事件

`subapp-basic` 应验证：

- 暴露 `mount()` 和 `unmount()`
- 提供完整 `index.html`
- 在挂载时读取主应用传入的数据
- 在卸载时正确清理
- 主动向主应用发事件

产出：

- 一套最小可运行示例

完成标准：

- 不依赖 `platform` / `system` 也能完整演示微前端生命周期。

### 阶段 4：完成贴近真实场景的示例（待后续迁移验证）

目标：验证当前运行时协议是否足以承载现有业务形态。

`host-platform-like` 应验证：

- 路由前缀类似 `/app/*`
- 主应用主题和白牌数据下发
- 导航驱动的子应用切换
- 子应用加载失败时的降级处理

`subapp-system-like` 应验证：

- 路由前缀类似 `/app/system`
- 完整 HTML 入口
- 主题事件同步
- 页面级路由与业务模块组织

产出：

- 一套接近 `platform` / `system` 的参考示例

完成标准：

- 新包示例的运行方式和旧系统的接入方式足够接近，便于后续迁移。

### 阶段 5：和现有仓库做对照验证

目标：确认新包和现有实现没有关键能力偏差。

主要工作：

1. 对照 `platform` 的注册逻辑检查 API 是否够用。
2. 对照 `system` 的接入方式检查生命周期契约是否一致。
3. 对照 `qt-base` 的历史实现补齐必要行为。
4. 记录当前不能覆盖的差异点。

产出：

- 差异清单
- 迁移建议

完成标准：

- 能回答“现有 `platform/system` 改造到新包，需要改哪些地方”。

### 阶段 6：文档、测试和发布准备

目标：让这个包具备被别人接手和使用的条件。

主要工作：

1. 编写包 README。
2. 编写示例运行说明。
3. 补齐关键单测或集成验证。
4. 统一命名、构建、导出字段。
5. 明确是否发布到私有 registry。

产出：

- 包说明文档
- 示例说明文档
- 发布前检查项

完成标准：

- 新人只看文档就能把示例跑起来。

## 8. 示例建设顺序

建议严格按下面顺序推进，不要一上来就做 `platform-like` 示例：

1. 先做 `packages/micro-frontend`
2. 再做 `apps/host-basic`
3. 再做 `apps/subapp-basic`
4. 跑通最小生命周期
5. 再做 `apps/host-platform-like`
6. 最后做 `apps/subapp-system-like`

原因：

- 最小示例是运行时验收场。
- 类真实示例是迁移验收场。
- 两类示例混在一起做，问题定位会很慢。

## 9. 风险与应对

### 风险 1：微前端模块对 `qt-base` 其他模块有隐式依赖

应对：

- 第一阶段先查清依赖，不急着复制文件。
- 能内部替代的依赖，在新包内就地替代。

### 风险 2：运行契约和现有系统不完全一致

应对：

- 先以当前 `platform` / `system` 的真实行为为准。
- 示例优先复现“加载 `index.html`”这条真实路径。

### 风险 3：过早暴露太多 API

应对：

- 第一版只暴露最小 API。
- 内部实现宁可保守，不要先公开再回收。

### 风险 4：示例写得太业务化

应对：

- `basic` 示例只做机制验证。
- `platform-like` / `system-like` 示例再承载业务形态验证。

### 风险 5：拆包后难以验证质量

应对：

- 把生命周期、通信、路由切换作为最低验收项。
- 保证每个阶段都有可运行产物，而不是只停留在源码搬迁。

## 10. 阶段性验收标准

至少要满足下面这些验收点，才算拆包真正可用：

1. 新包能独立构建。
2. `host-basic` 能加载 `subapp-basic`。
3. 子应用能正确挂载和卸载。
4. 主子应用能共享全局数据。
5. 主子应用能双向广播事件。
6. 子应用静态资源能按部署路径正确解析。
7. 类真实示例能复现 `/app/system` 这类接入方式。

## 11. 建议的首批任务

如果按执行顺序拆成首批任务，建议是：

1. 梳理 `qt-base/src/micro-frontend` 的依赖边界。
2. 在当前 workspace 新建 `packages/micro-frontend`。
3. 新建 `apps/host-basic` 和 `apps/subapp-basic`。
4. 先把 `setGlobalData`、`getGlobalData`、事件桥迁过去。
5. 再迁 `MicroFrontend`、`MicroApp`、HTML loader。
6. 最后补沙箱细节和类真实示例。

## 12. 结论

建议将 `qt-base` 的微前端部分拆包工作，正式落在当前内层 workspace 中推进。

这个 workspace 适合作为：

- 新包源码目录
- 示例应用目录
- 拆包文档目录
- 迁移验证目录

执行上不要直接从 `platform` / `system` 开始改，而应先在这个 workspace 里把运行时和示例打磨稳定，再回头接入现有仓库。

## 13. 当前运行与验收基线

安装依赖并启动两个示例：

```powershell
vp install
vp run dev
```

- 主应用：`http://localhost:5173/`
- 子应用 HTML 入口：`http://localhost:5174/`
- 主应用首页：`#/`
- 基础子应用：`#/app/basic`

提交前统一运行：

```powershell
vp check
vp test
vp run -r build
```

也可以使用根脚本一次完成相同范围的检查、测试和构建：

```powershell
vp run ready
```

最小运行时交付的浏览器验收包括：路由进入和离开、Shadow DOM 内容、共享资料重入、主子应用双向事件、重复挂载清理、加载失败降级，以及桌面和移动视口布局。类真实示例和生产仓库接入仍按阶段 4、阶段 5 推进。
