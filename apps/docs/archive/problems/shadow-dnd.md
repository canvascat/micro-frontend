# shadow DOM 下拖拽库失效问题

## 背景

在微前端场景下，子应用使用 `react-beautify-dnd` 时失效，无法拖动。

## 解决

通过调试发现，在 shadowDOM 内部，`react-beautify-dnd` 在监听 `mouseEvent` 时，事件对象冒泡到最外层时拿到的 `target` 是 `shadowRoot`。此前运行时将事件对象 `target` 使用 `Proxy` 进行了代理，但实际执行时触发了“非法调用”。

针对该问题，可以通过 `Object.defineProperty` 来重写 `event.target` 属性，这样就不用返回 `Proxy` 对象，使得函数调用不报错。

通过以上修改后，可以进行拖拽，但是拖拽后底部元素的动画丢失。排查原因为 `react-beautify-dnd` 中使用到了 `document.documentElement.scrollHeight`，而运行时最初将 `documentElement` 指向了子应用虚拟的 `html` 元素，导致 dnd 内部计算错误。

针对该问题，需要将 `documentElement` 指向全局的 HTML。因此后续使用 `documentElement` 时应以全局 `html` 为主。
