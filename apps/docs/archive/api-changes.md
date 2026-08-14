# 微前端变动

## Platform 修改

1. MicroFrontend 调整：
   - 实例化 MicroFrontend 时需要传递 app 挂载容器 container，可以是选择器也可以是实际节点，比如 '.app-container'。
   - MicroFrontend 移除 unloadApp 方法，app 卸载时不再将进行销毁。

## App 修改

1. 入口 index.tsx 需要导出 mount/unmount 方法，如下：

```js
/* eslint-disable @typescript-eslint/require-await */
import { AppStarter } from '@application/app-starter';
import { Startup } from '@host/sdk';
import React from 'react';
import './styles/index.scss';

import ReactDOM from 'react-dom';
import { Main } from './main/main';

// import all svg icons
const requireAll = (context: any) => context.keys().map(context);
const iconContext = require.context('./assets/icon', true, /\.svg$/);
requireAll(iconContext);

const appStarter = new AppStarter();
const container = document.querySelector('.app') as HTMLElement;

// 新增内容如下：
export const mount = () => {
  Startup.start(appStarter, <Main />, container);
};

export const unmount = () => {
  ReactDOM.unmountComponentAtNode(container);
};

// 下述代码只有在需要单独调试时才开启，否则开启后由于两次 mount 导致报错。
// if (process.env.NODE_ENV === 'development') {
//   mount();
// }
```

1. 打包配置 output 修改：

```js
output: {
  publicPath: isDevelopment ? '/' : 'auto',
  path: path.resolve(srcPath, outDir),
  // uniqueName: appName, // 移除
  library: 'micro-app', // 新增：umd 形式的包名，固定为 micro-app
  libraryTarget: 'umd', // 新增：导出为 umd 形式
}
```

## 代码对应（Platform 侧如何接到 mount/unmount）

App 以 UMD `library: 'micro-app'` 导出后，生命周期会出现在沙箱 `globalThis['micro-app']` 上。`MicroApp.getLifeCircles` 读取该对象并在 single-spa 的 mount/unmount 阶段调用。

Platform 构造 `new MicroFrontend(container)` 时传入的容器，只在 `MicroFrontend.getAppContainer()` 里解析一次，用于挂 Shadow Host；**不再** `unload`/销毁沙箱——`microApp.unmount()` 只 `sandboxContainer.unmount()`（inactive + 记录 rebuild），下次进入同一 App 再 `active` 并重建副作用。这与「移除 unloadApp」的产品变更一致。

跨 App 通信与共享数据在 `sandbox/global`：

```ts
// event.ts — 挂在 nativeWindow，保证跨沙箱也能收到
publishEvent(topic, event?)
subscribeEvent(topic, handler)

// data.ts — 挂在 nativeWindow 的约定 key 上
setGlobalData(key, value)
getGlobalData(key)
```
