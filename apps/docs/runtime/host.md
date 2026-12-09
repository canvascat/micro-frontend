# 注册与加载

主应用使用 `MicroFrontend` 绑定挂载容器并注册子应用：

```ts
import { MicroFrontend } from "micro-frontend";

const runtime = new MicroFrontend(".micro-app-container");

runtime.registerApp({
  name: "subapp-basic",
  route: (location) => location.pathname.startsWith("/app/basic"),
  url: "http://localhost:5174/",
  loading: (show) => {
    document.body.toggleAttribute("data-loading", show);
  },
  error: (error) => {
    console.error("子应用加载失败", error);
  },
});

runtime.start();
```

## 实例方法

| 方法                           | 参数                    | 说明                                                                     |
| ------------------------------ | ----------------------- | ------------------------------------------------------------------------ |
| `new MicroFrontend(container)` | `string \| HTMLElement` | 指定子应用渲染容器（传入选择器时在每次 `mount` 时动态查找）              |
| `registerApp(appConfig)`       | `MicroAppConfig`        | 注册子应用；若 `name` 已注册则跳过，避免重复注册                         |
| `unregisterApp(name)`          | `string`                | 按名称注销已注册子应用（返回 `singleSpa.unregisterApplication` Promise） |
| `start()`                      | —                       | 启动 `single-spa` 路由监听（幂等，多次调用只生效一次）                   |

## `MicroAppConfig` 字段

| 字段      | 类型                                          | 必填 | 说明                                                                  |
| --------- | --------------------------------------------- | ---- | --------------------------------------------------------------------- |
| `name`    | `string`                                      | 是   | 当前页面内唯一的子应用标识                                            |
| `route`   | `string \| ((location: Location) => boolean)` | 是   | `single-spa` 激活规则                                                 |
| `url`     | `string`                                      | 是   | 子应用 **HTML 入口**地址；相对路径会基于当前页面 `location.href` 解析 |
| `loading` | `(show: boolean) => void`                     | 否   | 首次拉取 HTML/脚本前触发 `true`，结束（含失败）后触发 `false`         |
| `error`   | `(error: unknown) => void`                    | 否   | 加载失败时触发，随后异常会继续向上抛出给 `single-spa`                 |

::: tip 跨域与资源路径说明
- 跨域加载子应用时，子应用服务需返回允许主应用源访问的 CORS 响应头（如示例子应用 `rspack serve` 已开启 `Access-Control-Allow-Origin: *`）。
- HTML 中的外部脚本、stylesheet 与 CSS `url(...)` 相对路径都会以子应用资源地址为基准解析，详情见 [HTML 加载与资源转译](/wiki/loader-and-assets)。
:::
