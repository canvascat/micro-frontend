# 方案二的约束

1. 主应用（Host）
   - CSS 处理
     - 打包时需要配置 `scoped css` 的 loader。
     - 主应用中对静态 HTML 中需要设置样式的时候，需要在 `html` 中添加对应的属性。
     - 使用 `scoped css`，需要使用 React，且不能使用动态添加的元素或内联 HTML。
     - 全局样式的处理
       - 需要将全局样式库的 CSS 当做全局样式，避免 CSS 被全局打包替换，此时会影响到 App 样式，比如 `html` / `body`，此时 App 不能再具有自己的 `html` / `body` 标签。
       - 或者 `html` / `body` 上全加属性约束，但无法阻止 CSS 的原生继承属性。
   - JS 处理
     - 注册 App
     - 设置 App 挂载节点
2. 子应用（App）
   - CSS 处理
     - 打包时需要配置 `namespace css` 的 loader。
     - 静态 HTML 根节点需要加上 `namespace`。
     - 是否保留 `html` / `body` 标签
       - 保留 `html` / `body`，那么主应用就应该采用属性约束的形式，不应该设置全局样式。
       - 如果不保留 `html` / `body` 标签，那么主应用就采用全局样式形式，App 加载时移除 `html` / `body` 标签即可。
   - JS 处理
     - 路由需要保持与主应用同步
     - 需要提供 `unmount` 方法，用于卸载 App 自身内容。
3. 部署
   - App 部署需要与主应用保持同域，或通过反向代理 / CORS 配置解决跨域拉取问题。
