# 开发调试问题

- 很多变量贯穿了多个库，导致不知道变量哪里被设置，哪里被修改，最终取值是什么。比如 baseURL 继承多次修改多次。
- widget 的 api 依赖了 platform 的地址，导致 widget 无法完全解耦。widget 部署到静态地址的时候，api 请求是基于宿主环境。
- widget locale storage.get 的时候可能为空。
- api 环境问题复杂，比较难理清各个 app/widget 的 static/api 等对应的环境，缺少最新的文档。
