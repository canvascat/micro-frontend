# 截屏时 `position: fixed` 层级低于 `sidebar` / `topbar` 问题

## 问题

`html2canvas` 截屏时，如果 `position: fixed` 的元素的父元素有 `position: relative`，就会导致截屏时，`fixed` 在 `relative` 后绘制，导致最终的绘制层级错误。

此 bug 属于 `html2canvas` 的已知问题，之前未出现是因为 `drawer` 直接挂在全局 `body` 上。但在子应用使用 Shadow DOM 后，`drawer` 挂载在子应用内部，如果父元素中存在 `position: relative`，就会产生层级错乱。

## 解决

`html2canvas` 已经 2 年未维护，基本不会再更新，所以只能修改其源码解决。

主要修改 `canvas/staking-context.ts` 文件，粗略的解决思路是：

1. 当 `position` 为 `fixed` 的时候，找到根节点或者是找到 `transform: xxx` 的目标元素，将当前 `stack` 加入到目标元素中（因为 `position: fixed` 是相对于目标元素进行定位的）。

![image2024-2-28_15-3-8.png](../attachments/image2024-2-28_15-3-8.png)

2. 绘制的时候，`position: fixed` 会被上层的 `overflow: hidden` 影响。所以还需要剔除 `position: fixed` 元素到目标元素间其他元素的 `overflow: hidden` 的影响。

![image2024-2-28_15-4-5.png](../attachments/image2024-2-28_15-4-5.png)
