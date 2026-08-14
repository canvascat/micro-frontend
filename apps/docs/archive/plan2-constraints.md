# 方案二的约束

1. Platform
   - css 处理
     - 打包时需要配置 scoped css 的 loader。
     - platform 中对静态 html 中需要设置样式的时候，需要在 html 中添加对应的属性。
     - 使用 scoped css，需要使用 react，且不能使用动态添加的元素或内联 html。
     - 全局样式的处理
       - 需要将 @host/style 的 css 当做全局样式 ，避免 css 被全局打包替换，此时会影响到 app 样式，比如 html/body，此时 app 不能再具有自己的 html/body 标签。
       - 或者 html/body 上全加属性约束，但无法阻止 css 的原生继承属性。
   - js 处理
     - 注册 app
     - 设置 app 挂载节点
2. App
   - css 处理
     - 打包时需要配置 namespace css 的 loader。
     - 静态 html 根节点需要加上 namespace。
     - 是否保留 html/body 标签
       - 保留 html/body，那么 platform 就应该采用属性约束的形式，不应该设置全局样式。
       - 如果不保留 html/body 标签，那么 platform 就采用全局样式形式，app 加载时移除 html/body 标签即可。
   - js 处理
     - 路由需要保持与 platform 同步
     - 需要提供 window.unmount 方法，用于卸载 app 自身内容。
3. 部署
   - app 部署需要与 platform 保持同域名，可以通过 nginx 进行代理配置成同域。
