# 微前端实现原理

在早期的微前端架构实践中，我曾零散地记录过实现过程与踩坑要点，这里将整体主链路串联起来，方便对照当前 `packages/micro-frontend` 的实现理解演进脉络。

## 整体实现流程

```mermaid
flowchart TD
  Route["路由变化"] --> Match["匹配 App"]
  Match --> Load["html-entry 加载"]
  Load --> Shadow["挂入 Shadow Root"]
  Shadow --> Sandbox["JS 沙箱执行"]
  Sandbox --> Mount["App.mount"]
  Mount --> Unmount["切换时 App.unmount"]
  Unmount -->|"沙箱驻留"| Route
```

对照 `packages/micro-frontend` 的实现，主链路可以概括为：

```mermaid
flowchart LR
  MF["MicroFrontend"] --> SS["single-spa"]
  SS --> MA["MicroApp.load"]
  MA --> HL["html-loader"]
  MA --> SR["Shadow Root"]
  MA --> SB["Sandbox + patchers"]
  SB --> EV["makeEvaluateFactory 执行 JS"]
  MA --> LC["App.mount / unmount"]
```

- `MicroFrontend`：注册 App、交给 single-spa 按路由激活。
- `MicroApp`：拉 HTML、建 Shadow Root、建沙箱、执行脚本、调生命周期。
- `sandbox/*`：Membrane 代理 `window`、patch `document`/`history`/`timer`、资源再转译。

## 路由切换

### 共享路由

首先，我们需要实现当路由切换时，去加载对应的 App。比如切换 `/app1` 时，应该加载 `app1`，切换到 `/app2` 时，应该加载 `app2`。通过监听 `popstate` 事件比较容易办到：

```js
window.addEventListener("popstate", (event) => {
  console.log(`location: ${document.location}, state: ${JSON.stringify(event.state)}`);
});
```

当通过 `history` 进行路由跳转时，`popstate` 事件回调可以拿到当前页面最新的 URL，此时只需要根据 URL 的信息去匹配当前需要展示的 App 即可。

这个监听与匹配的过程被封装成了 single-spa 库，它提供 `activeWhen` 配置让我们配置何时去加载 App，如下：

```js
singleSpa.registerApplication({
  name: "app1",
  app: () =>
    Promise.resolve({
      bootstrap: () => Promise.resolve(),
      mount: () => Promise.resolve(),
      unmount: () => Promise.resolve(),
    }),
  activeWhen: (location) => location.pathname.startsWith("/app1"),
});
```

利用 single-spa，我们能很容易实现路由切换到 `/app1` 去执行加载 `app1` 的逻辑了。

::: tip
`src/micro-frontend/micro-frontend.ts` 里，`registerApp` 把 `route` 原样交给 `activeWhen`，真正加载时再 `new MicroApp`：

```ts
singleSpa.registerApplication({
  name: appConfig.name,
  app: () => this.loadApp(appConfig),
  activeWhen: appConfig.route,
});
```

`loadApp` 返回 single-spa 需要的 `{ bootstrap, mount, unmount }`：`mount` 时把 Shadow Host 挂到构造时传入的 `container`，并调用子应用自己的 `mount`；`unmount` 对称调用子应用 `unmount`。这就是「共享路由 + 单 App 展示」在代码里的落点。
:::

但是，这种实现方式只适用于每次只显示单个 app 的情况。假如同一个页面需要显示多个 app 该怎么办呢？

```mermaid
flowchart LR
  subgraph SG_Page["同一浏览器页面 (单一 URL)"]
    Nav["顶部导航栏"]
    Side["侧边栏"]
    subgraph SG_Content["主内容区"]
      App1["App 1 区域"]
      App2["App 2 区域"]
    end
  end
  Note["共享路由无法用同一 path 同时激活多个 App"] -.-> SG_Content
```

### 虚拟路由

我们暂时没有多 App 共存的场景，但是许多开源的项目都有考虑这种情况。此时 single-spa 就不再适用了，因为 `/app1` 的路由最终只能匹配到 `app1` 而无法匹配到 `app2`，同一个路径难以代表多个 App 的路由信息。

因此，部分开源项目采用了虚拟路由的形式来解决多 App 共存的情况。他们通过拦截浏览器路由事件以及自定义的 `location`、`history`，实现了一套独立的虚拟路由系统，子应用运行在这套虚拟路由系统中，和主应用的路由进行隔离，避免相互影响。

```mermaid
flowchart LR
  Browser["浏览器 URL (/platform/apps?app1=...&app2=...)"] -->|"主路径同步"| Main["主应用路由变化"]
  Browser -->|"query 参数同步"| Query["location / history 代理"]
  Query <-->|"JS 沙箱同步"| App["App 内部路由变化"]
```

其中，Platform 的路由变化对应于主路径的变化，而 App 的路由变化全部同步到 `query` 参数当中。而需要实现这一点，就需要通过 JS 沙箱对 App 的 `location` 和 `history` 上的方法属性进行代理，让它们与 `query` 参数进行对应同步：

1. 当路由发生改变时，从 `query` 中解析出 App 的路径信息，然后同步给 App。
2. 当 App 内部进行跳转时，将 App 的路由同步到 `query` 参数当中。

由于当前我们项目里单个页面最多只存在一个 App，并且共享路由的 URL 相比于虚拟路由的 URL 更加简洁清晰，所以采取共享路由即可。

## App 加载

通过监听路由变化，我们已经知道何时需要加载 App，现在我们需要去加载一个 App。

### html-entry

通常来讲，一个 App 的入口是一个 `index.html` 文件，我们可以通过 `fetch` 方法将 App 的 HTML 请求回来，如：

```html
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Kernel</title>
    <link href="css/1bd4f9446759a603fe23.css" rel="stylesheet" />
  </head>
  <body>
    <div class="app"></div>
    <script defer="defer" src="js/1bd4f9446759a603fe23.js"></script>
  </body>
</html>
```

它包含一些静态资源，如 CSS、JS。要让这个 App 能够在 Platform 里渲染，最简单的方式是将 App 的整个 HTML 当做一个 DOM 节点，插入到 Platform 当中，让 CSS、JS 自动去加载执行。

但是这样没有解决 CSS 隔离、JS 变量隔离的问题，因为它们和 Platform 处于同一个运行环境。所以我们需要将 CSS / JS 单独抽离出来，用于后续做样式和 JS 隔离的处理：

![image2024-7-16_12-24-48.png](./attachments/image2024-7-16_12-24-48.png)

最终，一个 HTML 大概可以分解为四部分：

1. 所有的 `scripts` 脚本
2. 所有的 `styles` 样式
3. 所有的 `links` 样式
4. 移除了 `scripts` / `styles` / `links` 的 HTML 模板。

::: tip
`src/micro-frontend/loader/html-loader.ts`：

1. `fetch(url, { cache: 'no-store' })` 拉回 `index.html`
2. 用临时节点 `querySelectorAll` 拆出 `style` / `link` / `script`
3. `loadLinks`：按 App 的 `baseUrl` 把相对 `href` 拼成绝对地址再 `fetch` CSS 文本
4. `loadStyles` / `loadLinks` 都会走 `resolveCssRelativePath`，把 CSS 里的 `url(...)` 改成绝对路径（见下文样式隔离）
5. `createAppRoot`：用自定义标签（`app-html` / `app-head` / `app-body`）重建模板，**不把 script 节点拷进 body**（脚本后面单独在沙箱里执行）

这样 Platform 只需要一个 `url`，不必再给 App 预留 `#root` 挂载点——挂载点在 Shadow 内部由 App 自己的 HTML 决定。
:::

### js-entry

App 入口为 HTML 文件时我们称之为 `html-entry`，`js-entry` 顾名思义就是 App 的入口为 JS 文件。例如 Webpack Module Federation 或早期的资产模块打包方案，最终会将子应用打包为单个 `app_bundle.js` 文件，包含全部 JS 并动态插入 CSS。

这种方式相较于 `html-entry` 的缺点是：

1. 它需要外部定义一个挂载节点，供 JS 执行的时候将 UI 挂载到上面。比如 App 内部需要挂载到 `#root` 节点，那么 Platform 就得在外部去主动提供这么一个节点，如果没有提供就会渲染无效。这样就会导致 Platform 和 App 之间有一定的耦合。

   ```tsx{1}
   root = ReactDOM.createRoot(document.getElementById("root")!);
   root.render(<App />);
   ```

2. `js-entry` 将所有内容都打包到一个 JS 文件当中，体积较大，加载性能没有 `html-entry` 好。

因此，最终我们采用 `html-entry` 的形式来做 App 的加载。

## CSS 隔离

当我们拿到 CSS / JS 静态资源后，就需要开始做样式的隔离和 JS 环境的隔离了。CSS 隔离目前业界主要有两种方式：

### namespace css

比如 `app1` 里的 `div { font-size: 14px }`，会转换为 `.app1 div { font-size: 14px }`，在每个选择器前面加上一个命名空间 `.app`。

这种方式只能解决 App 与 App 间的样式问题，以及保证 App 的样式不会影响到 Platform，但是无法解决 Platform 样式影响到 App 样式的问题。

不过它的实现方式还是比较有意思的。按照一般的思路给 CSS 添加命名空间，通常是通过 webpack 的 loader 对 CSS 源码进行解析、分析选择器，然后挨个添加命名空间。

但是这种方式存在一个问题，它需要每个 App 对自身的打包代码进行改造，自己对自己进行样式隔离。那能不能 App 不修改自身的代码改造也能实现命名空间的功能呢？因为我们最理想的目标是不想要 App 做过多的处理，而是直接提供一个 URL 就能运行。

要实现这一点，就需要在运行时对 CSS 添加命名空间。但是将一个 CSS 的 parser 放到运行时似乎也不太合适，毕竟 CSS 的运行时占有一定的体积，以及实时解析比较耗性能。

所以社区里采用一个比较巧妙的方式来实现，即 `styleSheets`。每个 `<style>` / `<link>` 节点都会对应一个 `CSSStyleSheet` 对象：

```ts
// document.styleSheets[i]
CSSStyleSheet {
  ownerRule: null,
  type: "text/css",
  cssRules: CSSRuleList [
    // CSSStyleRule { selectorText: ".btn", style: CSSStyleDeclaration, ... }
  ]
}
```

在 `sheet.cssRules` 里能拿到完整的规则列表，通过遍历并重写 `selectorText` 即可在运行时达到添加命名空间的目的。

### shadowDOM

另一种方案是 shadowDOM。Shadow DOM 天然支持 CSS 样式的隔离，最常见的例子就是浏览器原生的 `<input>` 标签，它的占位提示内部结构就是一个 user-agent Shadow DOM：

```html
<input placeholder="block mode" type="text">
  #shadow-root (user-agent)
    <div pseudo="-webkit-input-placeholder" id="placeholder">block mode</div>
    <div></div>
</input>
```

那是不是意味着 shadowDOM 能够完美进行样式隔离呢？答案是否定的。由于 Shadow DOM 仍处于 DOM 嵌套结构当中，它还保留着 CSS 样式的继承特性。

比如在 `<input>` 标签，当我们在设置 `color: red` 时，它内部的 placeholder 也会变为红色。我们需要通过 `::placeholder` 的方式将 placeholder 置为我们想要的颜色。还有，像 CSS 变量如外部定义 `--color-red: red;`，shadowDOM 内部也能访问到该变量。

因此，shadowDOM 并非是真正意义上的完全隔离，但是它能解决绝大多数的场景，只在非常特定的情况下才可能造成样式间的影响，所以看作是相对比较简便且完善的 CSS 隔离方案。

### shadowDOM 隔离样式的实现

在 App 加载的流程中，我们拿到了 App 的 HTML，那么是不是直接将整个 HTML 塞进 Shadow DOM 内部就能完成样式的隔离呢？实际上不可行的，会产生几个问题：

1. `link` 标签直接放到 `body` 某个节点下面会发生什么？
   - 答案是页面会产生闪烁，原因是浏览器会优先解析 `head` 标签下的 `link` 标签，而 `body` 下方的 `link` 只有在 DOM 被解析完后才会开始加载生效，导致样式晚于 DOM 加载。
   - 因此，我们需要将所有的 `link` 标签转换为 `style` 标签，这也是为什么大家会看到 `head` 里一大堆 `style` 的原因。
2. `link` 的 `href` 路径问题
   - 从上面的 HTML 中我们可以看到 `link` 的 `href` 是相对路径。但是这个相对路径是相对于当前浏览器当前 URL，而非本身 App 的部署地址。
   - 所以，我们需要将 `link` 的 `href` 拼接上 App 的 URL，用完整的路径去加载才是正确的。
3. 路径其实还存在一个问题，`link` 的路径采用绝对路径是否可行？
   - 理论上来讲也是可行的，App 的 URL 拼接上绝对路径也能拿到最终的 App 资源的 URL，但是这对 App 的路径有一定的要求，即不能有 `basename` 等前缀，否则绝对路径拼接 URL 后会得到错误的静态资源。
   - 我们现在的 App 部署的位置包含很长的路径，这个时候使用绝对路径就不是很合适了。这也是为什么 webpack 在生产环境下需要配置 `publicPath` 为 `'auto'` 的原因。
4. 样式还有一个问题，那就是如果 CSS 里使用到了 `url('./path/xxx')`，由于 webpack 配置的 `publicPath` 为 `'auto'`，所以会生成一个相对路径的 `url()`。放到 shadowDOM 后，它默认是相对于浏览器的 URL，导致静态资源找不到。这里主要分为两种情况：
   - CSS 本身是在 `style` 里的，那么它本应该是相对于 App 的 URL 的。
   - CSS 本身是在 `link` 加载的样式里的，那么它本身的路径应该是相对于 `link` 的 `href` 路径的。
   - 因此，我们需要将 CSS 中 `url()` 的语法进行改造，将它拼接成一个完整的 URL。

解决完以上的问题，基本上就可以解决样式隔离问题。

::: tip
`MicroApp` 构造时创建宿主并 `attachShadow({ mode: 'open' })`；`load` 里把 `appRoot` 挂进 shadow，再把 styles/links 转成 `<style>` 塞进 `app-head`：

```ts
// micro-app.ts（节选）
const root = document.createElement("shadow-root");
root.attachShadow({ mode: "open" });
// ...
[...styles, ...links].forEach((style) => this.createStyle(head, style.code, style.attributes));
shadowRoot.appendChild(appRoot);
```

相对路径纠正在 `sandbox/shared/document/css-path.ts`：

```ts
// link 转 style 后，url() 会相对「当前页」而不是 App，必须改写
export function resolveCssRelativePath(code: string, src: string, base: string) {
  const baseUrl = src ? getAbsolutePath(src, base) : base;
  const urlReg = /(url\((?!['"]?(?:data):)['"]?)([^'")]*)(['"]?\))/g;
  return code.replace(urlReg, (_m, pre, url, post) => pre + getAbsolutePath(url, baseUrl) + post);
}
```

- 内联 `style`：`src` 为空，相对 App 的 html `url`
- 原 `link`：`src` 为该 CSS 文件绝对地址，相对该文件改写
  对应问题页：[背景图片地址错误](./problems/background-image-url)。
:::

## JS 隔离

JS 的隔离业界最常见的有两种方案，一种是 `window` 代理，另一种是 iframe。这里主要讲一下 `window` 代理的实现方式。

以一段简单的代码为例，如 App 里通过 `window.a = 1;` 对 `window` 进行赋值。如何才能让其不影响到全局的 `window` 呢？答案是 `Proxy` + `with`。

通过 `Proxy`，我们可以创建一个 `window` 代理对象。在这个对象中，每次设置值时会设置到一个新对象上，而非原始的 `window` 上。在获取值时，优先从新对象上获取。新对象上没有时，才从原始 `window` 对象上获取。这样，我们既能访问原始的 `window`，又不会去篡改 `window` 上的变量。如下：

```js
const appWindow = {};

const proxyWindow = new Proxy(appWindow, {
  get(target, key) {
    console.log("触发 get");
    return Reflect.get(target, key) ?? window[key];
  },
  set(target, key, value) {
    console.log("触发 set");
    Reflect.set(target, key, value);
  },
  has(target, key) {
    console.log("触发 has", key);
    return "key" in target;
  },
});
```

通过 `proxyWindow` 我们既可以访问 `window` 的变量，并且修改也不会覆盖 `window` 变量，而是会将值存储到 `appWindow` 上。

### `with` 作用

既然有了 `proxyWindow`，那么我们是否可以采用 CommonJS 的做法直接去执行 App 的 JS 代码呢？如下：

```js
function run(window) {
  // 实际 app 的 js 代码
  window.a = 1;
}

run(proxyWindow);
```

此时 `run` 函数内部访问的 `window` 都是指向的 `proxyWindow`。

但是，我们在使用或者设置 `window` 上的变量时，很多时候并不会去使用 `window` 调用，比如：

```js
function run(window) {
  console.log("window.a", window.a); // 1
  a = 2;
  console.log("window.a", window.a); // 1
}

run(proxyWindow);
```

此时 `a` 的地址指向的是原始 `window` 上的 `a`，而非 `proxyWindow`。最终 `a` 变量被设置到全局的 `window` 上去了，对全局 `window` 产生了污染。

这种场景下 `with` 就起作用了。`with` 语句可以将某个对象添加到作用域链的顶部，JS 在执行时，会从 `with` 中查找相应的变量定义。

一个比较常见的例子是，Vue 的模板字符串语法如 `{{ a }}` 为什么能访问到 `data`/`props`/`computed` 的数据呢？原因在于 Vue 模板编译后，会在渲染函数外层包裹一层 `with`，如下：

```
<template>
  <div> {{ a }} </div>
</template>

编译为：
with(data/props/computed) {
  render(a)
}
```

这样 `a` 变量就能在 `data`/`props`/`computed` 中查找对应的变量了。

同理，我们可以使用 `with(proxyWindow)` 的形式，让内部的 JS 在执行的时候，访问的变量来自于 `proxyWindow`。

```js
with (proxyWindow) {
  console.log("proxyWindow.a", proxyWindow.a); // 1
  a = 2;
  console.log("proxyWindow.a", proxyWindow.a); // 2
}
```

可以看到我们 `proxyWindow` 相当于是一个新的作用域，变量访问时，优先从 `proxyWindow` 上访问。

通过这种方式，我们就能将所有对于 `window` 属性的访问和设置都限制在 `proxyWindow` 内部。只需要将 App 的 JS 代码都放到 `with(proxyWindow)` 内部即可不对全局产生影响。比如以下这段代码，在实际执行的时候，外面会包裹一层 `with()`：

```html
<script defer="defer">
  ;(function(){with(this){const {window,self,globalThis,hasOwnProperty,eval,top,parent,document,Array,ArrayBuffer,Boolean,constructor,DataView,Date,decodeURI,decodeURIComponent,...} = this;
    console.log('Hello from Vite!', document.currentScript)
  }}).bind(window.__compartment_globalThis__0__)();
  ;(function(){var s=document.currentScript;if(s){s.remove();}})()
</script>
```

这段代码里有一个细节需要注意：很多变量都被提前定义出来了，为什么需要这么做呢？

原因在于之前遇到一次[性能问题](./problems/dev-jank)。经过上面的 `proxyWindow` 代理后，页面中的交互有一定的卡顿延迟。通过 debug 调试发现，`window` 代理的 `has` 属性中耗时比较长：

原因就在于，`with` 内部的变量都会去 `proxyWindow` 这个作用域中寻找，从而触发 `proxyWindow` 的 `has` 方法。比如简单的一句 `console.log()` 中的 `console` 也会去触发 `has`。

当整个 App 的 JS 执行时，`proxyWindow` 的 `has` 方法触发过于频繁，导致性能下降。

因此，对于 `window` 上固定不变的 API，提前解构出来，这样 App JS 执行时内部直接访问这些解构出来的变量而不用去触发 `has`，性能会提升不少。（tip: 通过 Performance，可以查看一段 JS 代码的耗时，这对于性能调试来讲十分方便）

::: tip
`sandbox/core/compartment/index.ts` 的 `makeEvaluateFactory` 把子应用源码包成：

```ts
return `;(function(){with(this){${globalObjectOptimizer}${source}
${sourceMapURL}}}).bind(window.${this.id})();${removeScriptNode}`;
```

- `with(this)`：`this` 绑到该沙箱的 `globalThis`（Membrane 产出的 proxy window）
- `globalObjectOptimizer`：`const { requestAnimationFrame, ... } = this`，减少 `has` 触发（对应开发环境卡顿问题）
- `sourceURL` / `sourceMappingURL`：尽量保住 sourcemap
- 末尾删掉 `document.currentScript`，避免残留 script 节点

`MicroApp.load` 里对每个 script：`sandbox.makeEvaluateFactory(code, url)` → 写入真实 `document` 上的 `<script defer>` 执行（注意：执行节点挂在 **native** body，作用域仍在沙箱里）。
:::

### 代理 `window`

接下来，我们只需要定义一个合适的 `proxyWindow` 就可以了。对于我们想要对 `window` 进行自定义的地方，我们只需要在 `proxyWindow` `get` 和 `set` 进行相应的劫持即可。比如，最常见的可能有以下几大类需要被劫持。

```mermaid
flowchart TB
  Exec["沙箱执行环境: with(proxyWindow) 包裹子应用代码"] --> Win["window 代理"]
  Exec --> Doc["document 代理"]
  Exec --> Loc["location 代理"]
  Exec --> His["history 代理"]

  subgraph SG_Win["window 隔离职责"]
    W1["变量读写隔离"]
    W2["事件监听代理 (addEventListener)"]
    W3["定时器清理 (setInterval)"]
    W4["请求与原生绑定处理 (fetch)"]
  end

  subgraph SG_Doc["document 隔离职责"]
    D1["查询方法重写 (querySelectorAll 等)"]
    D2["特殊属性重写 (forms / links / scripts)"]
    D3["app-head / app-body 重写"]
    D4["动态 script / link 转译"]
  end

  subgraph SG_Loc["location 职责"]
    L1["路径与域名基准解析"]
  end

  subgraph SG_His["history 职责"]
    H1["路由监听回收与虚拟路由扩展"]
  end

  Win --> SG_Win
  Doc --> SG_Doc
  Loc --> SG_Loc
  His --> SG_His
```

#### `window` 代理

比如 App 的 `window.addEventListener`，在 Platform 跳转到其他 App 的时候，当前 App 自身并不知道自己要被销毁，而是被 Platform 强制销毁的，所以 App 自身并没有 `removeEventListener`，造成内存泄露。那么这个时候我们将需要在强制销毁 App 的时候，同时将 App 的事件进行移除。这个时候我们就可以在 `proxyWindow` 里对 App 的 `addEventListener` 和 `removeEventListener` 进行劫持。收集 App 所有监听的事件，并且在 App 销毁时移除这些事件。

虽然微前端能够销毁 App 在 `window` 上的事件，但是后来我们并没有采取这种强制销毁 App 的方案。因为 App 的内存并没有完全释放，原因就在于 App 如果是被强制销毁的，App 内部不会走 `willUnmount` 生命周期，不会触发 React 的销毁流程，导致不能较好地释放 App 内存。因此，最终需要 App 自己在 `index.tsx` 文件中提供 `mount` / `unmount` 两个方法，当 App 切换后，调用当前 App 的 `unmount` 方法即认为 App 是合理卸载的。

::: tip
子应用需把生命周期挂到沙箱全局约定键 `micro-app` 上；`MicroApp` 读取后调用：

```ts
// micro-app.ts
private getLifeCircles = () => {
  const lifeCircles = (this.sandboxContainer.instance.globalThis as any)['micro-app'];
  const { mount = noop, unmount = noop } = lifeCircles ?? {};
  return { mount, unmount };
};

mount = (container) => {
  container.appendChild(this.shadowRootContainer);
  this.sandboxContainer.mount(shadowRoot);
  this.getLifeCircles().mount();
};

unmount = () => {
  this.getLifeCircles().unmount();
  this.sandboxContainer.unmount(); // inactive + 记录可重建副作用，不 dispose
  this.shadowRootContainer.parentNode?.removeChild(this.shadowRootContainer);
};
```

`createSandboxContainer`（`sandbox/core/sandbox/index.ts`）：

- `mount`：`sandbox.active()` → 恢复 bootstrapping 副作用 → `patchAtMounting`（事件/定时器劫持）→ 恢复 mounting 副作用
- `unmount`：对各 patcher 调 `free()` 得到 rebuild 函数存起来，再 `sandbox.inactive()`
- `unload` 才会 `dispose` 沙箱——切换 App 时只走 `unmount`，对应「沙箱驻留」结论（见 [应用编排与生命周期](/wiki/lifecycle)、[内存泄露排查](./memory-investigation)）

另外 `patchSandbox` 把 `__SVG_SPRITE__` 做成沙箱 intrinsic，避免 App 复用 Platform 的 sprite 挂载点（见 [svg-sprite-loader 问题](./problems/svg-sprite-loader)）。
:::

像其他的比如 `history` / `location` 等等同样是这样的代理模式，上面提到的虚拟路由也能像这样实现了，这里不做过多的介绍。

#### `document` 代理

之所以需要代理 `document`，是因为我们希望所有的弹窗内容以及动态添加的样式表都保留在 shadowDOM 内部。如果 App 访问的 `document.body` 是外部 `Window`，那么 App 就会将节点添加到 shadowDOM 外部去，而样式又在 shadowDOM 内部，导致弹窗等组件都失效。

所以，我们需要对 `document` 做劫持处理。主要需要做以下几个处理：

1. `document` 的所有查询操作都会被劫持，改为以 Shadow Root 开始往下查询，防止查询到外部节点然后将 HTML 添加到外部去了。
2. `document.head` 指向 `app-head` 节点，`document.body` 指向 `app-body` 节点。
3. `document.head` / `document.body` 添加节点的方式被劫持，让动态添加的 `style` / `link` / `script` 都会经过上面的隔离操作。
4. `document` 上其他属性劫持。如 `document.defaultView` 指向的是 `proxyWindow` 而非全局 `window`。

::: tip
`sandbox/patchers/document/proxy-document.ts` 用 `Proxy(document, …)` 覆盖读写，例如：

```ts
get: (target, propKey, receiver) => {
  if (propKey === "defaultView") return proxyWindow ?? nativeWindow;
  if (propKey === "documentElement" || propKey === "scrollingElement")
    return nativeDocument[propKey];
  if (propKey === "head") /* → shadow 内 app-head */ ;
  if (propKey === "body") /* → shadow 内 app-body */ ;
  if (propKey === "currentScript") /* 配合 publicPath:auto */ ;
  // querySelector* 等从 container（shadow root）起查
};
```

- `defaultView → proxyWindow`：堵住 history 等库走 `document.defaultView.addEventListener` 绕过 window 劫持的路径（[重复请求](./problems/duplicate-requests)）
- `head/body` 指到 App 虚拟节点：弹层、动态 style 留在 Shadow 内
- `appendChild` 等被改写：动态 script/link 再走 `transpileAssets`
- `currentScript` / `scripts`：配合 webpack `publicPath: 'auto'`（[require 图片路径](./problems/require-image-path)）
:::

如：

```ts
const proxyDocument = new Proxy(document, {
  /**
   * Read and write must be paired, otherwise the write operation will leak to the global
   */
  set: (target, propKey, value) => {
    switch (propKey) {
      case "createElement": {
        modificationFns.createElement = value;
        break;
      }
      case "querySelector": {
        modificationFns.querySelector = value;
        break;
      }
      default:
        target[propKey as keyof Document] = value;
        break;
    }
    return true;
  },
});
```

通过上面的劫持，基本上可以保证添加的 DOM 节点都被约束在 shadowDOM 内部。但是 `document` 的劫持并不是完美的，比如 `document.scripts`、`document.documentElement` 等只读或全局属性在不同业务场景下往往没有统一的标准取值，需要根据框架与运行环境谨慎适配。

### JS 执行

在拿到拼装好 `proxyWindow` 后的字符串后，就可以开始执行 JS 了。执行 JS 主要有几种方法：

| 特性     | `eval`           | `new Function`                | `<script>`             |
| -------- | ---------------- | ----------------------------- | ---------------------- |
| 语法     | `eval(string)`   | `new Function(args..., body)` | `<script>...</script>` |
| 作用域   | 当前作用域       | 自有作用域                    | 全局作用域或模块作用域 |
| 性能     | 较低             | 较高                          | 较好                   |
| 安全性   | 高风险（易注入） | 中等风险                      | 安全性依赖于源         |
| 可维护性 | 难以跟踪         | 可读性较高，但动态性复杂      | 易于维护               |
| 使用场景 | 不推荐           | 动态生成函数时                | 常规页面脚本加载       |

最开始采用的是 `eval`，最终产生了内存泄露的问题，并且难以排查。而且它能够访问外部上下文，相当于是对外部变量存在污染的可能。后来尝试 `Function`，相较于 `eval` 性能更好，并且它有自己的作用域，与外部相互隔离，但是似乎仍然存在内存泄露的问题。而 `<script>` 执行代码是最常见的也是性能问题最小的。因此最终采取 `<script>` 执行 JS。

在实际执行的时候，会有一个问题：`script` 的 `src` 这种形式被我们改为了 inline script 的形式。就像 `link` 改为了 `style` 一样，JS 打包后的相对路径同样会产生问题。那么 JS 的相对路径应该相对于谁呢？

webpack 的处理逻辑是，如果 JS 在 `script[src]` 中执行，那么它是相对于 `script` 的 `src`。如果 JS 是 inline script，那么它会找到一个带有 `src` 的 `script` 标签，用它的 `src` 作为相对路径的基准值。

但是这里就有一个问题，可以看到 webpack 内部是通过 `document.currentScript` 来判断当前正在执行的 `script` 是谁，从而来判断它的 `src`。但是可惜的是，shadowDOM 中执行的 `script`，它们的 `document.currentScript` 全部为 `null`，也就是相对路径都会失效。

为了解决这个问题，微前端内部将 `script` 的执行直接放到根 `body` 下去执行。这样就能拿到 `document.currentScript` 并且代码通过 `with` 将环境变量进行隔离。最后，执行完成后，在执行的代码后拼接一段代码，通过 `document.currentScript` 将当前的 `script` 标签移除，保证 App 的代码不在 Platform 中驻留。

另外一个问题是，App 的 JS 还可能是 `importmap` + `type="module"` 的形式，这种形式下的 JS 代码并不是直接放在 `with` 语法内部就可以执行的，而是要模拟浏览器对依赖的解析等行为，相对比较复杂。目前 App 内部也暂时没有这种形式，所以暂时未支持这种语法的 JS。

至此，按照这个思路已经可以实现一个最简的 JS 沙箱。

## 通信

### 事件通知

微前端提供了一对 API：`publishEvent` 和 `subscribeEvent` 用于 App 与 Platform 间的通信，其实现也非常的简单：

```ts
export const nativeWindow = Function("return window")() as Window;
export const nativeDocument = nativeWindow.document;
export const nativeLocation = nativeWindow.location;
```

```ts
// 全局事件监听
export const subscribeEvent = <T>(topic: string, handler: EventHandler<T>) => {
  const eventListener = (e: CustomEvent) => handler(e.detail);
  nativeWindow.addEventListener(topic, eventListener);
  return () => nativeWindow.removeEventListener(topic, eventListener);
};

export const publishEvent = <T>(topic: string, event?: T) => {
  nativeWindow.dispatchEvent(new CustomEvent(topic, { detail: event }));
};
```

通过全局 `window.addEventListener` 和 `dispatchEvent` 进行通信。

### 数据共享

另外一对 API 是 `setGlobalData` / `getGlobalData`，用于 App 和 Platform 间的数据共享，不过不是响应式的。它的实现本质上是都往全局 `window` 的某一个固定变量中写入和读取值。

```ts
// 全局数据共享
export const setGlobalData = (key: string, value: any) => {
  const globalData: Record<string, any> = nativeWindow[globalDataKey as any] ?? {};
  globalData[key] = value;
  nativeWindow[globalDataKey] = globalData;
};

export const getGlobalData = (key: string) => {
  const globalData: Record<string, any> = nativeWindow[globalDataKey] ?? {};
  return globalData[key];
};
```

## 调试

### 开发环境代理

我们在开发 App 时，由于需要来自于 Platform 的 token 和侧边栏，因此需要一套能在本地联动开发 App 和 Platform 的开发环境。需求可以简化为：

有 Platform 和 App 分别对应两个环境：

Platform: [http://localhost:3005](http://localhost:3005)

App：[http://localhost:3000](http://localhost:3000)

现在，我想开发 App，并且需要用到 Platform 的环境。

当前的解决方案为：

- 访问 `/dev/index.html` 路径，此时会代理到 [http://localhost:3005](http://localhost:3005)，即访问的是 Platform 的代理。
- Platform 运行时，会加载远程的所有 App。此时将当前 App 的地址重写到 [http://localhost:3000](http://localhost:3000)，这样 Platform 加载的就是本地的 App 了。

### sourcemap

前面我们将 `script` `src` 的文件改造成了 `script` inline 形式。而内联的 `script` 脚本是不会在 Chrome Sources 中显示，这就导致无法对 `script` 进行断点调试。同时，sourcemap 文件也会丢失。因此，我们在 `script` 代码处理的时候需要添加 source 相关信息：

```ts
makeEvaluateFactory(source: string, sourceURL?: string): string {
  const sourceMapURL = sourceURL
    ? `//# sourceURL=${sourceURL}\n//# sourceMappingURL=${sourceURL}.map\n`
    : "";

  const globalObjectOptimizer = this.constantIntrinsicNames.length
    ? `const {${this.constantIntrinsicNames.join(",")}} = this;`
    : "";

  // 执行完成后移除 script
  const removeScriptNode = `\n;(function(){var s=document.currentScript;if(s){s.remove();}})()`;

  return `;(function(){with(this){${globalObjectOptimizer}${source}\n${sourceMapURL}}}).bind(window.${this.id})();${removeScriptNode}`;
}
```

`sourceURL` 可以让浏览器知道当前脚本对应的文件路径，而 `sourceMappingURL` 则是源码的映射关系。

## 其他调试注意事项

1. Shadow DOM 节点在 Chrome DevTools Elements 面板中默认无法直接用全局 XPath 检索，需通过调试工具展开 `#shadow-root` 或使用 Playwright 等支持穿透的选择器定位。

## 开源方案

1. 阿里：[qiankun](https://qiankun.umijs.org/guide)（共享路由 + `namespace css` + `window` 代理）
2. 字节：[garfish](https://www.garfishjs.org/guide/)（与 qiankun 类似）
3. 腾讯：[wujie](https://wujie-micro.github.io/doc/guide/)（虚拟路由 + shadowDOM + iframe）
4. 京东：[micro-app](https://micro-zoe.github.io/micro-app/docs.html#/)（shadowDOM + `window` 代理 / iframe）

## 总结

微前端的实现多种多样，并没有哪一种方案是十全十美，具体还是需要根据实际使用场景和需求去选择。就像 qiankun 最开始罗列了各种 iframe 的致命缺点 - [Why Not Iframe](https://www.yuque.com/kuitos/gky7yw/gesexv)，但是后来又写一篇[为iframe正名，你可能并不需要微前端](https://juejin.cn/post/7185070739064619068)，两者针对的场景是不同的。

另外，微前端的实现难点主要集中在 css 和 js 的隔离上。用 iframe 和不用 iframe 的区别在于，一种是在完全相同的基础上定制有差异化的地方；一种是在完全差异化的情况下保证部分内容一致。

<!-- TOC -->
