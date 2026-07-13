# 微前端运行时拆包设计

## 背景

现有运行时位于 `qt-base/src/micro-frontend`，包含 55 个源文件，约 3,400 行代码，覆盖子应用注册、HTML 入口加载、Shadow DOM 挂载、沙箱、共享数据和全局事件。

生产环境中的现有消费者构成了本次拆包的兼容目标：

- `platform` 使用基于 Hash 的激活函数注册完整的子应用 `index.html` 地址。
- `system` 构建为名为 `micro-app` 的 UMD 类库，并暴露 `mount()` 和 `unmount()`。
- 共享数据存储在原生 `window` 上。
- 跨应用通知通过原生 `window` 上的自定义事件传递。

当前工作区是新建的 Vite+ monorepo。自动生成的 `apps/website` 和 `packages/utils` 是无用的模板内容，本次将予以删除。

## 范围

第一轮交付包含一个可独立构建的运行时包和两个基础应用：

```text
micro-frontend/
  apps/
    host-basic/
    subapp-basic/
  packages/
    micro-frontend/
```

本轮必须演示子应用注册、Hash 路由激活、HTML 入口加载、挂载、卸载、共享数据、双向事件、加载状态和加载失败状态。

`host-platform-like`、`subapp-system-like`、生产仓库迁移、软件包仓库发布和 `qt-base` 中非微前端能力均不属于本轮范围。

## 选定方案

采用兼容优先的整体迁移方案。将现有运行时作为一个完整单元迁移，不重写精简版加载器，也不发布依赖 `@qt/base` 的适配层。

该方案保留 `platform` 和 `system` 依赖的行为。拆包过程中可以进行范围严格受限、向后兼容的可靠性修正，但不替换现有运行协议、Shadow DOM 模型、沙箱设计或 Hash 路由约定。

## 工作区设计

根私有包从 `micro-frontend` 改名为 `micro-frontend-workspace`，避免与工作区内的正式包重名。

删除自动生成的 `apps/website` 和 `packages/utils`。根目录脚本和 Vite+ 任务覆盖新的运行时包和示例应用，并提供同时启动两个基础应用的本地集成调试命令。

项目继续统一使用 Vite+ 完成依赖安装、格式化、Lint、类型检查、测试、构建和开发服务启动。

## 运行时包

`packages/micro-frontend` 使用不带命名空间的包名 `micro-frontend`。

直接运行时依赖与现有实现保持一致：

- `single-spa`
- `es-toolkit`

现有代码中来自 `qt-base/core` 的 `EventHandler` 改为包内函数类型。新包不得导入任何其他 `qt-base` 模块。

公共入口只导出：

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

`MicroApp`、`Sandbox`、加载器内部实现、patcher、membrane 和常量均保持内部可见。包导出配置不得暴露内部路径。

## 运行契约

主应用注册的是子应用完整 HTML 入口地址，而不是 JavaScript 入口地址。运行时拉取 HTML，基于子应用部署地址解析并加载其中的样式和脚本，然后将生成的文档挂载到开放模式的 Shadow DOM 中。

子应用构建产物通过 `defineMicroAppLifecycle()` 注册生命周期；运行时仍从沙箱全局对象上的 `micro-app` 键解析：

```ts
interface MicroAppLifecycle {
  mount(): void | Promise<void>;
  unmount(): void | Promise<void>;
}

defineMicroAppLifecycle({ mount, unmount });
```

运行时同时支持同步和异步生命周期。在 single-spa 对应生命周期完成之前，运行时必须等待子应用生命周期和沙箱状态切换完成。

`MicroAppConfig` 保留现有字段，并增加一个可选且向后兼容的错误回调：

```ts
interface MicroAppConfig {
  name: string;
  route: string | ((location: Location) => boolean);
  url: string;
  loading?: (show: boolean) => void;
  error?: (error: unknown) => void;
}
```

加载失败时，运行时先调用 `error()`，再将同一个错误重新抛给 single-spa。

共享数据继续使用原生 `window` 上的键值状态。事件继续使用原生 `window` 上派发的 `CustomEvent`。`subscribeEvent()` 返回取消订阅函数。

## 兼容性可靠性修正

拆包同时包含以下有针对性的修正：

- 无论加载成功还是失败，可选的 loading 回调最终都收到 `false`。
- HTML、样式表和脚本请求遇到非成功 HTTP 状态时抛出包含资源 URL 的错误。
- single-spa 生命周期等待沙箱和子应用生命周期 Promise 完成。
- 缺少 `mount()` 或 `unmount()` 时，保留现有空操作降级行为，避免一个无效子应用阻塞其他应用，同时输出明确错误。
- 卸载过程等待生命周期完成、移除 Shadow DOM 宿主，并释放沙箱管理的监听器、定时器和 document patch。

本轮不新增重试策略、预加载、缓存 API、应用 props 协议或 History 路由模式。

## 基础主应用

`apps/host-basic` 是不依赖前端框架的 TypeScript 应用。它导入工作区中的 `micro-frontend` 包，并在类似 `#/app/basic` 的 Hash 路由下注册 `subapp-basic`。

主应用界面采用克制的工具型布局，包含：

- 主应用首页路由和子应用路由之间的导航。
- 子应用加载中、已挂载、已卸载和失败状态。
- 用于写入小型强类型示例对象的共享数据编辑器。
- 用于发送主应用到子应用事件的操作命令。
- 展示子应用到主应用消息的时间顺序事件日志。
- 尺寸稳定的子应用挂载区域。

子应用 HTML 地址通过 Vite 环境变量配置，并提供本地开发默认值。

## 基础子应用

`apps/subapp-basic` 是不依赖前端框架的 TypeScript 应用。其构建产物包含完整的 `index.html`，以及符合现有协议的经典单文件 UMD/IIFE 兼容脚本；该脚本通过 `defineMicroAppLifecycle()` 注册运行时所需的生命周期。

挂载时，子应用在自身 HTML 入口提供的 body 中渲染界面，读取当前共享数据，并订阅主应用事件。界面展示挂载状态和收到的数据，包含一个小型本地计数器，并可向主应用发布事件。

卸载时，子应用移除事件订阅和自身注册的监听器，并清空渲染状态。重新挂载不得产生重复订阅或重复 UI。

两个应用对常见操作统一使用 Lucide 图标，并为控件设置稳定尺寸，避免加载状态和动态内容导致布局跳动。

## 数据与事件流程

1. 主应用初始化共享数据和事件订阅。
2. 主应用注册子应用 HTML 地址并启动 `MicroFrontend`。
3. Hash 变化激活已注册的 single-spa 应用。
4. 运行时拉取 HTML 和引用资源，创建 Shadow DOM 文档和沙箱，并执行脚本。
5. 运行时从沙箱全局状态解析 `micro-app`，然后调用 `mount()`。
6. 主子应用通过原生 `window` 数据存储交换键值数据，通过原生 `window` 自定义事件发送通知。
7. 离开子应用路由时调用 `unmount()`，释放副作用并移除子应用 Shadow DOM 宿主。

## 错误处理

加载失败会继续传递给 single-spa，同时由主应用展示紧凑的失败状态。错误信息需要明确指出失败来源是 HTML 入口、样式表、脚本、容器、文档结构还是生命周期契约。

子应用加载失败后，主应用仍可继续使用。再次进入子应用路由时，是否重新尝试加载遵循 single-spa 的应用状态行为；本轮不额外实现独立的重试状态机。

通信处理函数自行负责领域错误。没有订阅者时发布事件仍是合法的空操作。

## 测试策略

运行时行为采用测试驱动开发。

单元测试和 DOM 测试覆盖：

- 设置、覆盖和读取共享数据。
- 事件发布、订阅、载荷传递和取消订阅。
- HTML 解析、相对资源解析、内联资源和 HTTP 请求失败。
- 重复注册应用、启动幂等性和主应用容器缺失。
- 同步和异步挂载、卸载行为。
- 加载成功和失败后的 loading 回调复位。
- 副作用清理和安全重新挂载。

工作区验证命令：

```text
vp check
vp test
vp run -r build
```

浏览器验收在同时启动两个应用后验证：

- 主应用首页路由不存在子应用内容。
- 进入子应用路由会拉取并挂载子应用。
- 子应用可以看到来自主应用的共享数据和事件。
- 子应用发送的事件只在主应用日志中出现一次。
- 离开路由会卸载子应用，再次进入时不会产生重复处理函数。
- 无效子应用地址能够结束 loading 状态并展示失败状态。

## 验收标准

满足以下条件时，第一轮交付完成：

1. `micro-frontend` 能在不导入 `qt-base` 的情况下完成构建。
2. 包公共 API 与本设计一致，并且不导出 `Sandbox`。
3. `host-basic` 能根据配置的 Hash 路由从 HTML 入口加载 `subapp-basic`。
4. 多次挂载和卸载不会产生重复副作用。
5. 共享数据和事件能够双向工作。
6. 子应用相对资源能够根据子应用部署地址正确解析。
7. 加载状态和失败状态能够正确结束。
8. Vite+ 检查、测试和递归构建全部通过。
9. 浏览器验收在桌面和移动端尺寸下通过，控件和内容不存在重叠。

## 延后工作

下一轮设计可以加入 `host-platform-like` 和 `subapp-system-like`，将拆出的包与生产环境接入方式进行对照，记录生产迁移改动，并准备发布到私有软件包仓库。这些工作不扩展本轮交付范围。
