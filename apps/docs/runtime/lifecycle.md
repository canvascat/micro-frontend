# 生命周期

子应用入口通过 `defineMicroAppLifecycle()` 向沙箱注册 `mount` 与 `unmount`：

```ts
import { defineMicroAppLifecycle } from "micro-frontend";

async function mount(): Promise<void> {
  // 渲染 UI、读取 getGlobalData()、注册 subscribeEvent()
}

async function unmount(): Promise<void> {
  // 清理业务挂载内容，并调用 subscribeEvent() 返回的 unsubscribe()
}

defineMicroAppLifecycle({ mount, unmount });
```

## 运行阶段说明

1. **首次激活（Load & Bootstrap）**：匹配路由后拉取子应用 HTML、样式与脚本，构建 Shadow DOM 与代理沙箱并执行子应用脚本；子应用此时通过 `defineMicroAppLifecycle` 注册钩子（若缺少 `mount` 或 `unmount`，运行时会报错并回退到空函数以免阻塞其他应用）。
2. **挂载（Mount）**：将子应用的 Shadow DOM 容器挂入主应用目标节点，激活并重建沙箱副作用后调用 `mount()`。
3. **卸载（Unmount）**：先调用子应用 `unmount()`，再卸载沙箱补丁（监听器/定时器/`history`）并将沙箱锁定，最后移除 Shadow DOM 节点。
4. **再次激活（Remount）**：复用原沙箱实例与 Shadow DOM 结构，解锁沙箱、重建动态样式表与副作用后再次调用 `mount()`。

> 需要深入了解沙箱与 `single-spa` 的交互时序与副作用重建原理，请参阅 [应用编排与生命周期](/wiki/lifecycle)。
