# 内存泄露问题

1. 强制刷新内存泄露

1. 打开 devtool 时才会有这个问题。([https://github.com/umijs/qiankun/issues/1073](https://github.com/umijs/qiankun/issues/1073))

1. 每次切换 widget 导致内存增加

1. eval 执行时占用内存（[https://github.com/umijs/qiankun/issues/832](https://github.com/umijs/qiankun/issues/832)、[https://github.com/Tencent/wujie/issues/581](https://github.com/Tencent/wujie/issues/581)）

chrome 内存的一些现象：

1. 采用 eval 执行，每次执行完成后，需要等一段时间，大概 30s~40s，它才会将内存增加的内存清除掉。
1. eval 内存被清除后，比上一次多加了 20MB 左右的内存。如果手动在 eval 里将这个内存释放掉，那么每次内存清除后就没有这个 20MB 的内存了。
   （下图初始状态为 30+ MB 内存。切换后内存增加了 20MB，为 50+MB。但是如果手动将内存清了，最后还是会回到 30MB）

![image2024-4-16_18-37-50.png](./attachments/image2024-4-16_18-37-50.png)

## 尝试方案

- 内存排查

  - 定位到三个点：

    - history.pushState/replaceState
    - widget-head
    - proxyListener

- zone.js

  - 引入后无效，还是会内存泄露

- 代码变更

## 一些结论

1. 使用 console.log 里面的内容不会被垃圾回收
1. 间接使用eval会导致其作用域在全局, 而如果在非严格下使用eval, 会导致eval可以创建变量

## 测试

- 刷新问题

  - 使用 eval 时，打开控制台刷新，内存累加
  - 使用 new Function，部分情况下刷新内存累加，部分情况下可以清除。
  - 使用 qiankun（script 加载） ，刷新时内存可以清除，不会累加。
  - 多次刷新后，内存累加可能是因为浏览器 debug 的原因。浏览器会在开发环境下进行内存累加，当关闭 devtools 时刷新无此问题。

- 切换 app 内存泄露问题

  - 当前方案：切换 app 时，销毁之前的 app。即销毁之前的 sandbox，重新创建新的 sandbox，并且内存不会被释放，最终导致内存泄露。
  - qiankun 方案：切换 app 时，不销毁之前的 app，只是 Inactive sandbox。下次切换回来时复用上一次的 sandbox。因此首次创建时内存一直保留，但后续创建时只需要极小的内存。但是 app 过多时也是会消耗大量内存。

## qiankun 测试

打开控制台的情况下：

|                               | app 切换时卸载                                                                                                                                                                                                                                                                                                    | app 切换时不卸载（驻留在内存）                                                                                                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 一直刷新 (以 asset app 为例） | 首次加载完成：120MB 刷新多次：447MB 等待一分钟：433MB 手动清理内存：296MB 切换到简单 App：297MB 切换到简单 App 并手动清理内存：297MB ![image2024-4-23_11-9-34.png](./attachments/image2024-4-23_11-9-34.png)                                                                                                      | 首次加载完成：123MB 刷新多次：470MB 等待一分钟：454MB 手动清理内存：296MB 切换到简单 App：297MB 切换到简单 App 并手动清理内存：297MB ![image2024-4-23_11-23-47.png](./attachments/image2024-4-23_11-23-47.png)     |
| 关闭 devtools 后刷新          | devtools 关闭后多次刷新内存得到释放。 ![image2024-4-23_14-53-7.png](./attachments/image2024-4-23_14-53-7.png)                                                                                                                                                                                                     | devtools 关闭后多次刷新内存得到释放。 ![image2024-4-23_14-58-53.png](./attachments/image2024-4-23_14-58-53.png)                                                                                                    |
| 切换 app                      | 首次加载 system: 85.8MB 切换 asset: 171MB 切换 system: 180MB 切换 asset:189MB 切换 system: 200MB 等待一分钟：184MB 手动清理内存：179MB 切换到简单 App：181MB 切换到简单 App 并手动清理内存：179MB ![image2024-4-23_11-15-4.png](./attachments/image2024-4-23_11-15-4.png) 刷新后：255MB 刷新后手动清理内存：154MB | 首次加载 system: 85.8MB 切换 asset: 168MB 切换 system: 174MB 切换 asset: 168MB 切换 system: 189MB 切换多次：319MB 等待一分钟：298MB 手动清理内存：297MB 切换到简单 App：299MB 切换到简单 App 并手动清理内存：297MB |
| 关闭 devtools 后多次切换      | 内存未释放，控制台内不会显示 debug 相关的内存信息。 ![image2024-4-23_14-55-13.png](./attachments/image2024-4-23_14-55-13.png)                                                                                                                                                                                     | 内存未释放，控制台内不会显示 debug 相关的内存信息。 ![image2024-4-23_15-1-50.png](./attachments/image2024-4-23_15-1-50.png)                                                                                        |

## 开源库内存问题

1. 问题集：

1. qiankun: [https://github.com/umijs/qiankun/issues?q=memory](https://github.com/umijs/qiankun/issues?q=memory)
1. micro-app: [https://github.com/micro-zoe/micro-app/issues/1070](https://github.com/micro-zoe/micro-app/issues/1070)
1. wujie: [https://github.com/Tencent/wujie/issues/593](https://github.com/Tencent/wujie/issues/593)

1. 内存问题的解决：

1. [https://github.com/umijs/qiankun/pull/2829/files](https://github.com/umijs/qiankun/pull/2829/files)
1. [https://github.com/umijs/qiankun/pull/715](https://github.com/umijs/qiankun/pull/715)

![image2024-4-23_15-55-42.png](./attachments/image2024-4-23_15-55-42.png)

1. [https://github.com/micro-zoe/micro-app/issues/1017](https://github.com/micro-zoe/micro-app/issues/1017)

![image2024-4-23_16-27-26.png](./attachments/image2024-4-23_16-27-26.png)

## 内存泄露场景

1. 全局变量
1. console.log 的对象不能被垃圾回收
1. 闭包
1. DOM 泄露：引用未被释放
1. timers：未清理定时器等
1. window/dom 的 event listener

## qiankun 改造

- [x] 改造过程

- [x] 测试

- [x] [chrome57 下 MutationObserver 报错](./problems/mutation-observer-chrome57)

- [x] [react compositionend 事件未触发问题](./problems/react-compositionend)

- [x] [requrie() 引入图片路径错误问题](./problems/require-image-path)

- [x] [scroll-into-view-if-needed 无法滚动](./problems/scroll-into-view)

- [x] [shadow DOM 下拖拽库失效问题](./problems/shadow-dnd)

- [x] [shadowDOM 事件冒泡 e.target 错误问题](./problems/shadow-event-target)

- [x] [sourcemap 失效问题](./problems/sourcemap)

- [x] [svg-sprite-loader 节点挂载问题](./problems/svg-sprite-loader)

- [x] [UiEvent view 指向代理 window 报错](./problems/uievent-view-proxy)

- [x] [多个 widget 同时加载时卡顿](./problems/multi-widget-jank)

- [x] [应用来回切换出现多次发送重复请求的问题](./problems/duplicate-requests)

- [x] [开发环境下卡顿问题](./problems/dev-jank)

- [x] [开发调试问题](./problems/dev-debug)

- [x] [截屏时 position: fixed 层级低于 sidebar/topbar 问题](./problems/screenshot-fixed-zindex)

- [x] [测试使用 querySelector 无法获取 shadowDOM 内部元素](./problems/test-shadow-query)

- [x] [背景图片地址错误](./problems/background-image-url)

## 参考

- [http://blog.404mzk.com/javascriptnei-cun-xie-lu-ji-fen-xi.html](http://blog.404mzk.com/javascriptnei-cun-xie-lu-ji-fen-xi.html)
- [https://juejin.cn/post/7054545859065118756](https://juejin.cn/post/7054545859065118756)
- [https://developer.chrome.com/docs/devtools/memory?hl=zh-cn](https://developer.chrome.com/docs/devtools/memory?hl=zh-cn)
- [https://stackoverflow.com/questions/58633947/what-is-means-in-distance-field-of-chrome-memory-devtool](https://stackoverflow.com/questions/58633947/what-is-means-in-distance-field-of-chrome-memory-devtool)
