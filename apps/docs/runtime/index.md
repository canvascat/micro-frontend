# 运行时概览

`micro-frontend` 以 HTML 为入口：主应用用 `MicroFrontend` 注册子应用；运行时获取子应用 HTML，将 DOM 与样式挂到 Shadow DOM，并在沙箱中执行脚本。共享数据与全局事件用于主子通信。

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

`Sandbox` 属于内部实现，不是公共 API。更细的说明见后续章节；完整示例见仓库内 `packages/micro-frontend/README.md`。
