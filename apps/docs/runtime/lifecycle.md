# 生命周期

子应用通过 `defineMicroAppLifecycle()` 注册 `mount` / `unmount`：

```ts
import { defineMicroAppLifecycle } from "micro-frontend";

async function mount(): Promise<void> {
  // 渲染、读共享数据、注册监听
}

async function unmount(): Promise<void> {
  // 对称清理副作用，并清空挂载内容
}

defineMicroAppLifecycle({ mount, unmount });
```

路由首次激活时加载 HTML 与脚本并调用 `mount()`；失活时调用 `unmount()` 并移除 Shadow DOM。再次进入会再次 `mount()`，因此副作用必须可重复挂载。
