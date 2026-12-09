# API 参考概览

`micro-frontend` 以 **HTML 入口** 接入子应用：主应用通过 `MicroFrontend` 注册并调度子应用；子应用通过 `defineMicroAppLifecycle` 暴露挂载与卸载钩子；主子之间通过共享数据与全局事件通信。

```ts
import {
  MicroFrontend,
  defineMicroAppLifecycle,
  getGlobalData,
  publishEvent,
  setGlobalData,
  subscribeEvent,
} from "micro-frontend";
```

- 如果你是第一次在本地运行示例，请先看 [快速开始](/guide/getting-started)。
- 如果想深入沙箱、HTML 加载器、DOM 补丁与原生 Realm 的内部实现，请阅读 [架构 Wiki](/wiki/)。
- `Sandbox`、`Compartment`、`Membrane` 等属于内部实现，不作为公共 API 暴露。
