# 微前端说明文档

- 为什么需要这么改动？想要达到的目的是什么？
- 是怎么实现的？
- 做了哪些改动，有什么影响？
- 里面存在什么问题？

## 背景

某些微前端演进前期的架构中采用主应用（Platform）+ 子应用（App）的模式，主应用作为应用基座，通过联邦模块的形式进行 App 的加载与卸载。这种模式下存在一些问题，比如：

- Platform 与 App 的 CSS 样式相互影响
- Platform 与 App 的 SVG 命名重复问题
- Platform 与 App 的 JS 文件名称冲突问题
- App 卸载不完全干净的问题
- ...

总结来说，由于 App 和 Platform 之间的静态资源（如 HTML / CSS / JS 等）没有进行隔离，导致我们在开发 App 的时候需要去关注这些静态资源的加载或执行是否会受到 Platform 的影响，或者是影响到 Platform。

为此，针对上面的问题开发层面也做了一些修改，比如组件库支持样式前缀的功能，但是没有从根本上解决资源间互相影响的问题。

## 目标

App 能够独立运行，不用关心运行环境，不用关心约束，和对其他人的影响，包括 CSS、JS、框架等。

## 实现

当 Platform 加载 App 时，要达到以上的目的，需要对 App 的 HTML / CSS / JS 隔离。目前采取的方案是通过 shadowDOM + `window` 代理的方式进行隔离。

::: tip
当前仓库的实现在 `packages/micro-frontend`：`MicroApp` 负责 Shadow Root + `loadHtml`；`Sandbox`（Membrane/Compartment）负责 `window` 代理与 `with` 执行；`patchProxyDocument` 把 `document` 查询/挂载约束在 Shadow 内。逐步说明见 [实现原理](./implementation)（文中已嵌代码）。
:::

### shadowDOM

shadowDOM 原生支持 CSS 样式的隔离，所以只需要将 App 的所有节点以及包括 `style` 都添加到 shadowDOM 中，那么就能达到样式互不影响的目的。

这里就有一个问题，App 静态的节点比较容易添加到 shadowDOM 中，如果是动态添加的节点则没那么容易直接添加到 shadowDOM 中。比如 App 中的抽屉，会自动挂载到 `document.body` 上，这个时候节点就超出了 App 的 shadowDOM 根节点范围。还有动态添加的 `style` 标签等等都存在同样的问题。

这个问题的根本原因在于 App 和主应用使用了同一个 `document` 对象。因此，App 使用 `document` 查询元素时实际上是以整个文档的根节点开始查询的，那么就有可能查询到主应用的节点上，从而导致“App 的 JS 修改了主应用的节点”的问题。因此需要采用 `window` / `document` 代理来解决这个问题。

### `window` 代理

在传统模式下，App 的 JS 在执行时与主应用处于同一个 `window` 环境之下，导致它们之间对变量的设置、对 DOM 的操作等都存在相互影响的可能。

通过 `window` 代理的方式，以主应用的 `window` 为基准，为 App 单独创建一个代理 `window`，让 App 所有的 JS 都在这个代理 `window` 环境下执行，从而实现 App 的 JS 执行与主应用互不影响的效果。

### 流程

```mermaid
flowchart TD
  Start["加载 App"] --> Fetch["获取 App HTML"]
  Fetch -->|"解析"| Static["初始 HTML / CSS"]
  Fetch -->|"解析"| Scripts["JS 脚本"]
  Static -->|"挂载"| Shadow["Shadow Root"]
  Scripts --> Sandbox
  subgraph Sandbox["JS 沙箱"]
    S1["全局变量隔离"]
    S2["window 代理"]
    S3["document 代理"]
  end
  Sandbox -->|"提取动态添加的 JS"| Scripts
  Sandbox -->|"代理挂载 DOM"| Shadow
  Shadow --> Done["渲染完成"]
```

### `window` 代理实现

1. 通过 `eval` 和 `with` 配合，可以让一段代码在特定环境下执行，如下：

   ```js
   (0, eval)(`(function(window){
     with(window){
       ${code};
     };
   }).call(window.proxyWindow, window.proxyWindow)`);
   ```

2. 基于初始 `window` 创建一个 `window` 代理。

```js
private createProxyWindow() {
    const nativeWindow = rawWindow;

    const customWindowProperties: Record<number | string | symbol, boolean> = {};

    // svg-sprite-lader: https://github.com/JetBrains/svg-sprite-loader/blob/master/runtime/browser-sprite.js#L5C30-L5C44
    // app.unmount()
    const propertiesNotShared = new Set(['__SVG_SPRITE__', 'unmount']);

    const proxyWindow: Window = new Proxy(this.microAppWindow, {
      get: (target, propKey) => {
        if (['self', 'globalThis', 'window'].includes(propKey.toString())) {
          return proxyWindow;
        }

        if (propKey === 'document') {
          return this.proxyDocument;
        }

        if (propKey === 'location') {
          return this.proxyLocation;
        }

        // 如果属于定制属性，则直接返回
        if (customWindowProperties[propKey] || propertiesNotShared.has(propKey.toString())) {
          return Reflect.get(target, propKey);
        }

        // 如果自身存在，则直接返回
        const value = Reflect.get(target, propKey);
        if (value) {
          return value;
        }

        // 如果是 window 上的属性，则取 window 上的值
        const rawValue = (nativeWindow as any)[propKey];

        // 如果兜底的值为函数，则需要绑定 window 对象，如：console、alert等
        if (typeof rawValue === 'function' && !isConstructor(rawValue) && !isBoundFunction(rawValue)) {
          return rawValue.bind(nativeWindow);
        }

        // 如果自身不存在，且 window 原型上也不存在，则直接返回 undefined
        return rawValue;
      },
      set: (target, propKey, value) => {
        if (propKey === 'location' || propKey === 'document') {
          return true;
        }

        if (!Reflect.has(target, propKey)) {
          customWindowProperties[propKey] = true;
        }
        return Reflect.set(target, propKey, value);
      },
      // 注意：proxyWindow 包含自身 window 属性以及初始化 window 属性。
      // 但是使用 propKey in originalWindow 导致性能低下，需要对 window 的一些全局变量进行缓存，让其少尽可能少的调用 get/has
      has: (target, propKey) => {
        if (propertiesNotShared.has(propKey.toString())) {
          return propKey in target;
        }
        return propKey in target || propKey in nativeWindow;
      }
    });
    this.proxyWindow = proxyWindow;
  }
```

3. 基于初始 `document` 创建一个 `document` 代理

```js
private createProxyDocument() {
    const rootElement = this.shadowRoot;
    const nativeDocument = rawDocument;
    const { nodeTags } = this;

    this.proxyDocument = new Proxy(this.microAppDocument, {
      get: (microAppDocument, propKey) => {
        // 代理属性
        const value = Reflect.get(microAppDocument, propKey);
        if (value) {
          return value;
        }

        // 子应用节点查询处理
        if (
          propKey === 'getElementsByTagName' ||
          propKey === 'getElementsByClassName' ||
          propKey === 'getElementsByName'
        ) {
          return new Proxy(rootElement.querySelectorAll, {
            apply(querySelectorAll, _ctx, args) {
              let arg = args[0];
              if (propKey === 'getElementsByTagName' && arg === 'script') {
                return nativeDocument.scripts;
              }
              if (propKey === 'getElementsByClassName') arg = '.' + arg;
              if (propKey === 'getElementsByName') arg = `[name="${arg}"]`;

              let res: NodeList[] | [];
              try {
                res = querySelectorAll.call(rootElement, arg);
              } catch (error) {
                res = [];
              }

              return res;
            }
          });
        }
        if (propKey === 'getElementById') {
          return new Proxy(rootElement.querySelector, {
            apply(target, _ctx, args) {
              try {
                return target.call(rootElement, `[id="${args[0]}"]`);
              } catch (error) {
                return null;
              }
            }
          });
        }
        if (propKey === 'querySelector' || propKey === 'querySelectorAll') {
          return new Proxy(rootElement[propKey], {
            apply(target, _ctx, args) {
              if (args[0] === 'head' || args[0] === 'body')
                return rootElement.querySelector((nodeTags as any)[args[0]]);

              return target.apply(rootElement, args);
            }
          });
        }

        // 子应用属性修正
        // todo: proxyWindow 有可能为空
        if (propKey === 'defaultView') return this.proxyWindow ?? rawWindow;
        if (propKey === 'documentURI' || propKey === 'URL') return this.proxyLocation?.href;
        if (propKey === 'documentElement' || propKey === 'scrollingElement') return rootElement.firstElementChild;
        if (propKey === 'activeElement') return rootElement.querySelector(nodeTags.body);
        if (propKey === 'forms') return rootElement.querySelectorAll('form');
        if (propKey === 'images') return rootElement.querySelectorAll('img');
        if (propKey === 'links') return rootElement.querySelectorAll('a');
        if (propKey === 'scripts') return rootElement.querySelectorAll('script');
        if (propKey === 'stylesheets') return rootElement.querySelectorAll('style');

        const { specialProperties, shadowProperties, shadowMethods } = DOCUMENT_PROXY_PROPERTIES;

        // 子应用 document 属性代理
        if (shadowProperties.includes(propKey.toString())) {
          return Reflect.get(rootElement, propKey) ?? Reflect.get(nativeDocument, propKey);
        }

        const handleNewNode = (node: Node) => {
          if (isScriptElement(node)) {
            return this.addNewScript(node);
          }

          if (isLinkElement(node)) {
            return this.addNewLink(node);
          }

          if (isStyleElement(node)) {
            return this.addNewStyle(node);
          }

          return node;
        };

        // 子应用 head，body 特殊处理
        if (specialProperties.includes(propKey.toString())) {
          const mountNode = rootElement.querySelector((nodeTags as any)[propKey.toString()]) as HTMLElement;
          if (!mountNode) return null;

          // 添加元素
          const rewriteAppendOrInsertChild = (
            rawDOMAppendOrInsertBefore: <T extends Node>(newChild: T, refChild?: Node | null) => T
          ) =>
            function appendChildOrInsertBefore<T extends Node>(
              this: HTMLBodyElement | HTMLHeadElement,
              newChild: T,
              refChild?: Node | null
            ) {
              const newNode = handleNewNode(newChild);
              return rawDOMAppendOrInsertBefore.call(this, newNode, refChild);
            };

          mountNode.appendChild = rewriteAppendOrInsertChild(Node.prototype.appendChild);
          mountNode.insertBefore = rewriteAppendOrInsertChild(Node.prototype.insertBefore);

          // 移除元素
          const rewriteRemoveChild = (rawDOMRemoveChild: <T extends Node>(newChild: T) => T) => {
            return function removeChild<T extends Node>(this: HTMLBodyElement | HTMLHeadElement, newChild: T) {
              if (this.contains(newChild)) {
                return rawDOMRemoveChild.call(this, newChild);
              }
            };
          };
          mountNode.removeChild = rewriteRemoveChild(Node.prototype.removeChild);

          // 插入元素
          const rawInsertAdjacentElement = mountNode.insertAdjacentElement;
          mountNode.insertAdjacentElement = (position, node) => {
            const newNode = handleNewNode(node);
            return rawInsertAdjacentElement.call(mountNode, position, newNode);
          };

          return mountNode;
        }

        // 子应用 document 方法代理
        if (shadowMethods.includes(propKey.toString())) {
          return (
            (rootElement as any)?.[propKey]?.bind(rootElement) || (nativeDocument as any)[propKey].bind(nativeDocument)
          );
        }

        // 全局 document
        const rawValue = (nativeDocument as any)[propKey];

        // 如果是函数，需要绑定 document 对象
        if (typeof rawValue === 'function' && !isConstructor(rawValue) && !isBoundFunction(rawValue)) {
          return rawValue.bind(nativeDocument);
        } else {
          return rawValue;
        }
      },
      set: (target, key, value) => {
        Reflect.set(target, key, value);
        return true;
      },
      has: (target, propKey) => {
        return propKey in target;
      }
    });
  }
```

1. 整体的代理结构如下（见 [架构 Wiki · 沙箱内核](/wiki/sandbox-core)）：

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

## 微前端改动

由于 Platform 和 App 间使用 shadowDOM 和 `window` 代理进行隔离了，所以有一些点需要注意：

1. App 变成了一个完全单独的项目，可以独立开发，不依赖于主应用进行启动。App 内部不能直接访问主应用的 DOM 结构等等。
   - App 也由联邦模块的形式改为独立打包，通过 HTML 入口接入。
   - App 自身静态配置与国际化资源不再依赖主应用，而是 App 自己管理。
2. App 不再需要通过组件库前缀进行样式隔离，因为已经通过 shadowDOM 进行隔离。
3. 当 App 在主应用中时，应通过运行时提供的公共通信 API 进行主子应用间通信：
   - 参数共享：
     - 持久化传参：通过 `localStorage` 进行存储。
     - 非持久化传参：运行时提供 `setGlobalData` 和 `getGlobalData` 用于在原生全局 `window` 上读写共享数据。
   - 事件通信：
     - 运行时提供 `subscribeEvent` / `publishEvent` 方法用于主子应用间的事件通信，底层基于原生 `window` 的 `CustomEvent`。

::: tip
- `publishEvent` / `subscribeEvent`：在 `nativeWindow` 上触发 `CustomEvent`，保证跨沙箱也能通信
- `setGlobalData` / `getGlobalData`：写在 `nativeWindow` 约定 key 上，非响应式共享
  详见 [架构 Wiki · 跨沙箱通信与原生 Realm](/wiki/global-bridge)。
:::

4. App 在主应用中时，JS 访问到的都是 `window` proxy 对象和 `document` proxy 对象。因此需要注意几点：
   - `window` proxy：
     - 已知问题：`new MouseEvent()` 中的 `view` 参数不能直接设置代理 `window`，因为 `MouseEvent` 不支持传入 `Proxy` 对象。
   - `document` proxy：
     - `document` 的查询都是以 App 的根节点开始进行查询，而非主应用的根节点进行查询。
     - `document.body` / `document.head` 也都是以 App 的根节点开始，构建的虚拟 `body` / `head` 节点。

更多接入约定见 [API 参考](/runtime/)。

## 问题

- [问题记录](./problems/)
