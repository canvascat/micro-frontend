# 微前端测试用例

原页主要是外部入口，**用例明细在飞书多维表，未迁入本仓库**。本地验收请对照：

- [问题记录](./problems/)：兼容性与回归点
- [实现原理](./implementation)：路由 / 加载 / 隔离 / 生命周期
- [内存泄露排查](./memory-investigation)：切换与刷新场景

建议自测清单（由问题与实现文档归纳）：

1. 路由切换加载正确 App，卸载后无残留请求叠加
2. App 内样式不污染 Platform，弹层挂在 App Shadow 内
3. 图片 / CSS 背景相对路径正确
4. 输入法 composition 正常；拖拽 / scroll-into-view 在 Shadow 下可用
5. 多 Widget 同时加载不长时间卡死；慢网切换无白屏
6. 关闭 DevTools 后刷新 / 切换的内存表现符合预期
