# 微前端技术方案

```mermaid
flowchart TB
  App["子应用 (App)"] -->|"router 指定 basename (如 /app/system)"| Pack["打包配置 (可选 CSS 命名空间)"]
  Pack --> Entry["子应用静态入口 (index.html)"]

  Host["主应用 (Platform)"] -->|"启动"| Reg["registerApp() 注册所有 App"]
  Reg --> Start["start() 监听 URL 变化并匹配配置"]
  Start -->|"路由命中"| Load["加载 App (fetchHTML -> 沙箱 + Shadow DOM)"]
  Entry -.->|"fetchHTML 拉取入口"| Load
```

## 背景

在早期演进架构中，一般采用 主应用（Platform）+ 子应用（App）的模式，主应用作为基座通过 single-spa 加联邦模块控制 App 的加载与卸载。这种模式下通常存在一些典型问题：

1. css 样式相互影响问题：
   - 问题描述：当 Platform 加载和卸载 App 时，由于样式文件都是“全局”性质的，导致 Platform 和 App 间、不同 App 间的样式可能存在覆盖问题，并且这种影响是不可控的。
   - 当前解决方案：
     - 当前采用 App 前缀 + 组件前缀的方式进行解决。Platform 和 每个 App 都有各自的类名前缀，同时也包含各自的组件库前缀。样式覆盖时，使用各自的前缀进行覆盖，能够有效地减少 App 间样式相影响的问题。
     - 此外，在 App 卸载时，当前方案会将相应的 App 样式文件卸载，以保证 App 间的样式互不影响。
   - 当前方案的不足：
     - 由于 Platform 与 App 存在嵌套关系，这种方式依然无法避免 Platform 的样式影响 App 样式的可能性。
     - 需要组件库配合提供前缀的功能，如果基础组件库支持前缀而上层共享样式未覆盖，对样式覆盖依旧存在冲突风险。
     - 不能保证 App 资源加载和卸载的时序是完全正确的。
     - 当前方案基于规范的约束，如果开发人员未遵循规范，依然会产生样式影响的问题。
2. svg 命名重复问题
   - 问题描述：由于 Platform / App 都采用 svg-sprite-loader 处理 svg，Platform / App 最终生成一个共同的 svg，如果 Platform / App 重名，就会产生 svg 被覆盖的问题。
   - 当前解决方案：
     - 当 App 卸载时，会人为的卸载对应的 svg 节点，类似于 css 的解决方案。
     - 虽然卸载了 svg，但是又存在个别 App 卸载失败的问题，因此又在 Platform / App 打包的时候为 svg 加上统一前缀。
   - 当前方案的不足：
     - 该方案能解决问题，并未做到 Platform / App 资源间完全的隔离。
3. js 文件名称冲突问题
   - 问题描述：在联邦模块中，App 将 shared 依赖打包后 chunkId（若使用默认短数字 chunkId）可能会出现冲突，导致不同子应用间加载错 chunk。
   - 当前解决方案：
     - 通过 webpack 为打包后的 chunk id 加上项目前缀。
   - 当前方案的不足：
     - 同 svg 方案，资源未完全隔离
4. js 异步操作问题
   - 问题描述：如果 App 内部存在异步请求，当 App 卸载后，css 文件已经被卸载。此时异步请求拿到结果，打开弹出提示，会发现 css 样式已经不存在，导致弹窗内容显示异常。
   - 当前解决方案：
     - 统一对请求标记来源，当检测到为跨 App 时，不会响应请求结果。
   - 当前方案的不足：
     - 理想情况下，App 卸载后没有相关的 DOM 结构，js 的执行也不会对非 App 的 DOM 进行操作。这里只约束了请求这一种场景，但其他的异步操作也有可能会存在该问题。
5. ...

综上，可以看出当前方案对 App 间静态资源如 dom / css / js 都做了特殊处理以达到隔离的目的。但是这些特殊处理会导致在进行 App 的开发时，会有许多的约束。一旦没有遵循相应的约束，就还是会产生相同的问题。

同时，约束的增加，也意味着 App 开发的复杂度增加，开发者需要承担更重的心智负担，影响开发效率。更重要的是，这种约束也仅仅只针对解决已出现的问题，无法避免一些资源间相互影响的未知问题。

## 目标

基于上述问题，需要对当前的架构进行优化，并实现以下目标：

- 目标一：（最理想，可对外）App独立运行，不用关心运行环境，不用关心约束，和对其他人的影响，包括css，js，框架
- 目标二：（退而求其次，满足内部开发）App采用统一的技术栈和接入方式，但是不用做太多去隔离自身所要做的额外工作，比如css随便写，图标随便用。

目标可以被分解为：

**目标一**

- [ ] 样式隔离（App 间 / Platform 与 App / App 与 Widget）
- [ ] 元素隔离
- [ ] js 运行隔离
- [ ] App 技术栈无关
- [ ] App 无需关心是否被接入

**目标二**

- [ ] 在不做太多隔离工作的情况下进行样式隔离（同上三类）
- [ ] svg 隔离
- [ ] App 技术栈统一的前提下，js 运行互不影响
- [ ] App 接入方式统一

以上目标对应的前提是：

1. Platform 作为基座用于加载卸载 App，Platform 每次最多只会展示一个 App。
2. 每个 App 可能会存在多个 Widget。

## 遍历已有方案

针对目标，方案主要考虑资源隔离和 App 接入方式两方面的问题。

- 资源隔离分为样式隔离、元素隔离、js 隔离。
- 接入方式分为 App 加载方式和路由整合方式。

### 样式隔离

| 目标                                                                                                                          | 方案                                                                                                                 | 实现方式                                                                                 | 目标实现                                                                                                                                                                                                                                                | 优点                                                                                                                                                                                 | 缺点                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 目标二                                                                                                                        | 手动添加类名/样式前缀                                                                                                | Platform、App 都遵循前缀规范，添加各自的类名前缀。样式覆盖时采用各自的类名前缀进行覆盖。 | ✅ App 间样式隔离<br>❌ Platform 与 App 样式隔离<br>❌ App 与 Widget 间样式隔离                                                                                                                                                                         |                                                                                                                                                                                      | - App 需要遵循较多开发规范约束才能达到隔离的效果，开发心智负担较大。<br>- 所有组件库需要配合提供样式前缀等功能才能达到App 间样式隔离的目的。                      |
| 动态样式加载与卸载                                                                                                            | 在加载 App 之前记录已有的style/link 标签，在 App 卸载后，将 style/link 标签恢复到之前记录的状态                      | ✅ App 间样式隔离<br>❌ Platform 与 App 样式隔离<br>❌ App 与 Widget 间样式隔离          | - 处理比较简单                                                                                                                                                                                                                                          | - App 切换无法保证时序的正确性，可能会出现样式卸载错误问题。<br>- 不易控制 App 内部动态添加的 style/link 标签。                                                                      |                                                                                                                                                                   |
| - css-modules<br>- styled-components<br>- css-in-js                                                                           | 每个组件内部都会生成一个独有的类名                                                                                   | ✅ App 间样式隔离<br>❌ Platform 与 App 样式隔离<br>❌ App 与 Widget 间样式隔离          |                                                                                                                                                                                                                                                         | - 只能控制自身的隔离性，不能解决对组件库样式覆盖时造成的冲突。<br>- 改造成本过大，需要改造所有项目及组件库。                                                                         |                                                                                                                                                                   |
| 构建时样式隔离                                                                                                                | 样式命名空间 namespace css 通过 webpack 为根节点添加唯一类名， css 选择器添加 scoped，如 .demo {} 变为 .app .demo {} | ✅ App 间样式隔离<br>❌ Platform 与 App 样式隔离<br>❌ App 与 Widget 间样式隔离          | - 相较于手动添加类名前缀，此方案更简单<br>- qiankun、micro-app 都有此方案的实现，较为成熟。                                                                                                                                                             | - 需要通过 js 约束添加的 dom 都在 App 内，否则添加 scoped css 后弹窗添加到 body 后样式会失效。<br>- 由于打包后所有 css 都会加 .app 选择器，所以需要对 html/body 等元素进行特殊处理。 |                                                                                                                                                                   |
| scoped css （类似 Vue） 每个节点都会加一个唯一标识符，css 的选择器的最后一级添加该标识符，如 .demo {} 变为 .demo[name=app] {} | ✅ App 间样式隔离<br>✅ Platform 与 App 样式隔离<br>✅ App 与 Widget 间样式隔离                                      | - 兼容性较好，能完全隔离                                                                 | - 由于是编译处理，所以对动态添加的 widget 是不会有 scoped，此时进行样式覆盖也是无效的。<br>- 需要对技术栈进行约定，比如 React，只能处理 createElemment/cloneElement 语法，无法处理 dangerouslySetInnerHTML 设置的 DOM。<br>- 理论上会导致编译速度变慢。 |                                                                                                                                                                                      |                                                                                                                                                                   |
| 目标一                                                                                                                        | shadow DOM                                                                                                           | App style/link 都添加到 shadow DOM 中                                                    | ✅ App 间样式隔离<br>✅ Platform 与 App 样式隔离<br>✅ App 与 Widget 间样式隔离                                                                                                                                                                         | - css 完全隔离<br>- qiankun、micro-app、wujie 都有用 shadow DOM 实现，该方案比较成熟。                                                                                               | - 需要通过 js 约束添加的 dom 都在 App 内。<br>- shadowDOM 自身与框架之间存在一些兼容性问题，比如 [React 事件冒泡](https://github.com/facebook/react/issues/10422) |
| iframe                                                                                                                        | App style/link 都在 iframe 中加载                                                                                    | ✅ App 间样式隔离<br>✅ Platform 与 App 样式隔离<br>✅ App 与 Widget 间样式隔离          | - css 完全隔离<br>- 其他静态资源也完全隔离                                                                                                                                                                                                              | - 隔离后会导致弹窗无法居中，难以解决。<br>- 隔离后会导致事件无法冒泡到全局，解决较复杂。                                                                                             |                                                                                                                                                                   |

### 元素隔离

元素隔离的目的是让 App 内的节点能够都挂载 App 根节点内部，比如弹窗、svg 等等。防止 App dom 元素与 Platform 元素冲突。

| 目标          | 方案                              | 实现                                                         | 实现目标    | 优点                                                                                 | 缺点                                    |
| ------------- | --------------------------------- | ------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| 目标二        | svg-sprite-loader                 | App 添加 svg 名称前缀防止冲突                                | ✅ svg 隔离 | - 使用简单<br>- 不用改造                                                             | - App 的 svg 需要按照统一规范进行开发。 |
| @svgr/webpack | svg 节点在 App 中以 HTML 形式存在 | ✅ svg 隔离                                                  | - 使用简单  | - App 的 svg 需要按照统一规范进行开发。                                              |                                         |
| 目标一        | js 代理                           | 对 document 进行代理，让 App 内部节点都挂载到 App 根节点以下 | ✅ 元素隔离 | - 元素都隔离                                                                         | - js 处理有一定的复杂度。               |
| iframe        | iframe 隔离                       | ✅ 元素隔离                                                  | - 隔离简单  | - 隔离后会导致弹窗无法居中，难以解决<br>- 隔离后会导致事件无法冒泡到全局，解决较复杂 |                                         |

### js 隔离

| 目标        | 方案                                                                                                                 | 实现                                                                                                                | 目标实现                                                                 | 优点                                                                                                                                                                                                                                                                                                                                                                      | 缺点                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 目标二      | webpack 打包                                                                                                         | 采用 webpack 打包，将变量都约束在模块内部，并约束不对 window 进行修改等操作。                                       | ✅ App 技术栈统一的前提下，js 运行互不影响。                             |                                                                                                                                                                                                                                                                                                                                                                           | - 需要通过规范约束，无法做到完全的隔离。                                                                          |
| 目标一      | 快照模式                                                                                                             | 当进入 App 时，记录 Platform 当前的 window 环境，当 App 卸载时，将当前 window 环境还原成Platform 时的 window 环境。 | ✅ js 隔离                                                               | - 处理简单<br>- qiankun 将该方案作为降级处理                                                                                                                                                                                                                                                                                                                              | - 只能隔离 App 间的覆盖问题，Platform 与 App 还是共用一个 window<br>- 只能约束全局变量，无法处理 Dom 约束等问题。 |
| window 代理 | 重写 window/document 上的部分方法，使得 App 内 document 添加节点时，都代理到 App 内，而非 document.body 等外部节点。 | ✅ js 隔离                                                                                                          | - 没有 Dom 割裂等问题<br>- qiankun、micro-app 都采用该方案，技术较为成熟 | - 需要覆写 window/document 等变量，有一定的复杂度。                                                                                                                                                                                                                                                                                                                       |                                                                                                                   |
| iframe      | App js 在 iframe 中执行                                                                                              | ✅ js 隔离                                                                                                          | - 资源完全隔离                                                           | - Url 不同步问题，浏览器刷新 iframe url 状态丢失、后退前进按钮无法使用<br>- UI 隔离<br>- 比如弹窗全局居中问题（resize 也需要居中）<br>- 比如 iframe 的 Dropdown 想要在 Paltform 上触发点击事件时关闭。<br>- 上下文完全隔离，比如 token 等状态需要进行同步。<br>- 慢。每次子应用进入都是一次浏览器上下文重建、资源重新加载的过程。<br>- 无法共享依赖，会导致资源重复加载。 |                                                                                                                   |

### 接入方式

| 方案       | 实现                                                                          | 实现目标                           | 优点                                                                            | 缺点                                                                         |
| ---------- | ----------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| html entry | 加载时获取 App 的整个 html 来加载 App，分析 html 结构然后执行里面的 js 文件。 | 目标一： ✅ App 无需关心是否被接入 | - 能获取到 App 的初始结构，可以通过这些结构直接渲染 App，App 不用关心是否被接入 |                                                                              |
| js entry   | 将 App 打包成 js 的形式，暴露统一的接口供外部调用，如联邦模块。               | 目标二： ✅ App 接入方式统一       | - 联邦模块可以轻松的共享 js                                                     | - 需要向外部暴露接口，App 需要为被接入做一些处理<br>- 需要统一打包后处理的结 |

html entry 相较于 js entry，App 的接入方式会更简单，App 与 Platform 更加解耦。因此，采用 html entry 会更好一些。

### 路由方式

| 方案     | 实现                                                                                                                 | 实现目标                           | 优点                                                   | 缺点                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 虚拟路由 | 子应用与主应用路由分开，子应用路由当做 ?app=xxx 的形式添加到 url 中，如 /platform/home?system=%2Fsystem%2Findex.html | 目标一： ✅ App 无需关心是否被接入 | - 不用关心子应用的路由形式，子应用能够更好的独立运行。 | - url 不够直观<br>- 应用间的跳转需要通过特定的方式来跳转，实际上还是没有完全独立（但如果只是 Platform 控制 App 切换时，App 能保持独立）。<br>- 有一定的开发成本，需要进行路由同步等行为。 |
| 共享路由 | 子应用和主应用的路由都对应于同一个 url，如 /app/system/index.html                                                    | 目标二： ✅ App 接入方式统一       | - url 比较直观，符合直觉<br>- 开发成本较小             | - App 路由的 basename 需要根据在 Platform 中具体的使用情况来定，存在耦合性。                                                                                                              |

针对目标二，采用共享路由处理更简单，url 也更直观。针对目标一，采用虚拟路由更符合 App 独立运行的需求。

### 遍历业界方案

基于以上几种方式进行组合，再结合业界已有方案，有以下理论可行方案：

#### 方案一： css 命名空间 + scoped css + window 代理 + 共享路由

实现：

- Platform 采用 socped css 的方式隔离 css。
- 通过 window 代理将 App 的节点都约束到 App 根节点内部，通过 webpack 为 App 所有的 css 选择器添加命名空间。

目标实现：

- 目标二：
- [x] 在不做太多隔离工作的情况下进行样式隔离
- [x] App 间样式隔离
- [x] Platform 与 App 样式隔离
- [ ] App 与 Widget 间样式隔离
- [x] svg 隔离
- [x] App 技术栈统一的前提下，js 运行互不影响。
- [x] App 接入方式统一

优点：

- dom 处于同一上下文，没有兼容性问题。
- 实现复杂度不高，可控性较强。
- 改动成本低，几乎只需要改 webpack 配置即可实现。

缺点：

- scoped css 的缺点会在 Platform 上体现，因此对 Platform 有一定的约束。
- 由于 App 采用前缀的方式进行样式隔离，所以可能会影响到 Widget 的样式。

#### 方案二：shadow DOM + window 代理 + 虚拟路由

实现：通过 window 代理将 App 的节点都约束到 shadow DOM 内。

目标实现：

- 目标一：
- [x] 样式隔离
- [x] App 间样式隔离
- [x] Platform 与 App 样式隔离
- [ ] App 与 Widget 间样式隔离
- [x] 元素隔离
- [x] js 运行隔离
- [x] App 技术栈无关
- [x] App 无需关心是否被接入

优点：

- App 能够保持独立运行，接入简单。
- micro-app、qinakun、飞冰都有采用此方案。

缺点：

- [qiankun 官方推荐不使用](https://github.com/umijs/qiankun/pull/1061)[ shadow DOM](https://github.com/umijs/qiankun/pull/1061)，[shadow-dom 与 react <17 兼容问题](https://github.com/umijs/qiankun/issues/2013)，(测试时没有发现有问题，业界通过 [react-shadow-dom-retarget-events](https://www.npmjs.com/package/react-shadow-dom-retarget-events) 解决）。
- qiankun 还提到 shadow DOM 可能还会存在一些其他的兼容性问题，如 @font-face、 svg 等。

#### 方案三：shadow DOM + iframe + 虚拟路由

实现：通过 iframe 执行 js，通过代理将节点添加到 shadow DOM 内，如 wujie。

目标实现：

- 目标一：
- [x] 样式隔离
- [x] App 间样式隔离
- [x] Platform 与 App 样式隔离
- [ ] App 与 Widget 间样式隔离
- [x] 元素隔离
- [x] js 运行隔离
- [x] App 技术栈无关
- [x] App 无需关心是否被接入

优点：

- App 能够保持独立运行，接入简单。
- iframe 相较于 window proxy 有更好的 js 隔离性。
- wujie 采用该种方案实现。

缺点：

- shadow DOM 与 React 兼容问题。
- 无界中会有一些[未知的事件问题](https://github.com/Tencent/wujie/issues/300)。

#### 方案四：iframe + 虚拟路由

实现：通过 iframe 加载 App。

目标实现：

- 目标一：
- [x] 样式隔离
- [x] App 间样式隔离
- [x] Platform 与 App 样式隔离
- [ ] App 与 Widget 间样式隔离
- [x] 元素隔离
- [x] js 运行隔离
- [x] App 技术栈无关
- [ ] App 无需关心是否被接入

优点：

- 资源的完全隔离，相比于代理，不会有一些奇奇怪怪的问题。
- 实现成本低。

缺点：

- 无法通过简单的方法解决弹窗居中问题。
- 需要 App 配合来解决 iframe DOM 割裂问题，如事件冒泡等。

## 方案设计

在以上方案中，方案一、方案二、方案三都能解决 Platfrom 与 App 间的隔离问题。方案二与方案三的区别在于 js 的隔离是采用 window proxy 还是 iframe。考虑到 window proxy 的方案在业界采用较多，相较于 iframe 的隔离方案更成熟，稳定性更好一些。所以针对目标一，采用方案二来实现。

另外，考虑到 Widget 的存在，并且 Widget 理论上是需要共享运行环境的，所以Widget 之间仅需要做 css 的隔离即可。而 css 的隔离需要考虑 App 与 Widget 之间的嵌套关系，这种嵌套关系的样式隔离目前有两种解决方案：

1. shadow DOM 隔离：
   - shadow DOM 隔离的前提是需要约束 Widget 里的 dom 都在 Widget 当中。这个其实不大容易做到，因为很可能会用到一些使用了 document.body 的组件，从而导致样式失效。
2. scoped css 隔离：
   - scoped css 有一些本身存在的一些缺点没法解决，但放在 widget 之中似乎可以解决嵌套样式覆盖问题。比如 App 内除组件外的样式（即 App 用户覆盖的样式）在 webpack 打包时都采用 scoped css，让 App 中用户设置的样式不影响到 Widget。
   - 这种方法的缺点是没法避免组件库之间的样式冲突问题。

如果 widget 能保证不使用 document.body 等内容，那么它将更适合 Widget 的隔离方案。否则，scoped css 会更好一些。考虑到 widget 的使用场景不同，对应的解决方法也不相同，以下方案主要针对 widget 可能会使用到 document.body 的情况考虑，并且允许 App 与 Widget 使用的组件库的都无前缀的情况，此时采用 scoped css 来隔离 widget 的样式。

### 方案一：shadow DOM + window 代理 + html entry + 虚拟路由

实现：

- 采用 html entry 的方式加载 App，通过 window 代理将 App 的节点都添加到 shadow DOM 内。如 micro-app、qiankun。
- 通过 scoped css 保证 App 与 Widget 间的样式隔离

```mermaid
flowchart TB
  subgraph SG_Host["主应用 (Platform): div { color: red }"]
    subgraph SG_App["App (Shadow Root): div { color: green }"]
      W1["微组件 1 (Shadow Root): div { color: blue }"]
      W2["微组件 2 (Shadow Root): div { color: pink }"]
    end
  end
```

- 采用虚拟路由的形式来隔离父子应用的路由，让 App 不用关心自身路由。

目标实现：

- 目标一：
  - [x] 样式隔离（App 间 / Platform 与 App / App 与 Widget）
  - [x] 元素隔离
  - [x] JS 运行隔离
  - [x] App 技术栈无关
  - [x] App 无需关心是否被接入

优点：

- 满足 App 保持独立运行的需求，App 接入方式简单，不用关心被 Platfrom 接入。
- 相较于 scoped css，shadow DOM 原生隔离样式，效果更好。

缺点：

- [qiankun 官方推荐不使用](https://github.com/umijs/qiankun/pull/1061)[ shadow DOM](https://github.com/umijs/qiankun/pull/1061)，[shadow-dom 与 react <17 兼容问题](https://github.com/umijs/qiankun/issues/2013)，(但是测试时没有发现问题，业界采用[react-shadow-dom-retarget-events](https://www.npmjs.com/package/react-shadow-dom-retarget-events)解决）。
- App 需要为 widget 的隔离做样式隔离的处理，防止自身样式影响到 widget。
- 虚拟路由会让主应用路由和子应用路由共存，应用间的路由切换相较于共享路由更复杂。

### 方案二： css 命名空间 + scoped css + window 代理 + html entry + 共享路由

实现：

- Platform 采用 scoped css 的方式隔离 css。
- 通过 html entry 的方式加载 App，通过 window 代理将 App 的节点都约束到 App 根节点内部，通过 webpack 为 App 所有的 css 选择器添加命名空间。
- App 样式覆盖时（不包括组件库样式）采用 scoped css，使得 App 样式不影响 Widget 样式。

```mermaid
flowchart TB
  subgraph SG_HostScope["主应用 (Platform): div[data-id-host] { color: red }"]
    subgraph SG_AppScope["App: .app div[data-id-app] { color: green }"]
      W1Scope["微组件 1: .widget1 div { color: blue }"]
      W2Scope["微组件 2: .widget2 div { color: pink }"]
    end
  end
```

目标实现：

- 目标二：
  - [x] 在不做太多隔离工作的情况下进行样式隔离（App 间 / Platform 与 App / App 与 Widget）
  - [x] SVG 隔离
  - [x] 统一技术栈前提下 JS 运行互不影响
  - [x] App 接入方式统一

优点：

- dom 处于同一上下文，没有兼容性问题。
- 实现复杂度不高，可控性较强。
- 改动成本低，几乎只需要改 webpack 配置即可实现。

缺点：

- scoped css 的缺点会在 Platform 上体现，因此对 Platform 的技术栈以及使用的组件有一定的限制。
- App 需要为 Widget 的样式隔离做 scoped css 样式处理，此时对 css 的引入方式有一定的要求。

## 具体实现

### 方案一：

采用 shadow DOM + window proxy + 虚拟路由的方案。

#### 整体流程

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

#### 虚拟路由

通过 js window 代理，将 App 的 location，history 进行代理，让 App 的路由变化与 url query 里的路径进行同步。

```mermaid
flowchart LR
  Browser["浏览器 URL (/platform/apps?app1=...&app2=...)"] -->|"主路径同步"| Main["主应用路由变化"]
  Browser -->|"query 参数同步"| Query["location / history 代理"]
  Query <-->|"JS 沙箱同步"| App["App 内部路由变化"]
```

#### 使用 HTML entry 加载 App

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

#### js 沙箱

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

参考 [js 沙箱简版实现](https://github.com/micro-zoe/micro-app/issues/19)

### 方案二：

采用 scoped css + namespace css + window proxy + 共享路由的方案。

#### 整体流程（共享路由）

```mermaid
flowchart LR
  Pop[popstate / history] --> SPA[single-spa activeWhen]
  SPA --> Load[加载对应 App]
```

```mermaid
flowchart LR
  Browser["浏览器 URL"] --> Main["主路径 = 主应用"]
  Browser --> Query["query = 各 App 虚拟路径"]
  App["App history/location 代理"] <--> Query
```

#### namespace 实现思路

实现目标：将 App 的 css 都添加 namespace，使 App 间样式不相互影响。

核心实现逻辑：通过 webpack loader 处理所有 css 样式，将样式选择器前面加上当前项目的选择器（根命名空间），参考 [compileStyle](https://github.com/vuejs/component-compiler-utils/blob/master/lib/stylePlugins/scoped.ts)：
**添加根命名空间**

```js
const postcss = require("postcss");
const selectorParser = require("postcss-selector-parser");

const namespacePlugin = postcss.plugin("add-namespace", (options) => (root) => {
  root.each(function rewriteSelector(node) {
    node.selector = selectorParser((selectors) => {
      selectors.each((selector) => {
        const prefix = selectorParser.className({ value: "app-namespace" });
        prefix.spaces.after = " ";
        selector.prepend(prefix, node);
      });
    }).processSync(node.selector);
  });
});

const namespacePlugin = postcss.plugin("add-namespace", (options) => (root) => {
  root.each(function rewriteSelector(node) {
    if (!node.selector) {
      return;
    }
    node.selector = selectorParser((selectors) => {
      selectors.each((selector) => {
        let node = null;

        const prefix = selectorParser.className({ value: "app-namespace" });
        prefix.spaces.after = " ";
        selector.prepend(prefix, node);
      });
    }).processSync(node.selector);
  });
});
module.exports = function (source) {
  const result = postcss([namespacePlugin]).process(source, {});
  return result.css;
};
```

存在的问题：

- 所有的内容都添加了命名空间，导致 base.css 里全局样式属性最终会失效，需要增加忽略某些文件或标签的功能等。
- 该方案无法解决 Platform / App 嵌套时产生的样式覆盖。

#### scoped css 实现思路

实现目标：将 Platfrom 的 css 打包为 scoped css，使其不影响 App 样式。将 App 用户设置的样式打包为 scoped css（不打包组件库样式，因为 scoped css 并不能处理组件库内部的一些 dangerouslySetInnerHTML），让其不影响 Widget。

核心实现逻辑：主应用打包时，为所有的 React 节点添加固定的属性，如 `data-id-app`，为所有的 css 选择器添加属性约束，如 `.demo[data-id-platform]`。

1. 所有节点添加属性的实现：[参考实现](https://github.com/gaoxiaoliangz/react-scoped-css/blob/main/packages/babel-plugin-react-scoped-css/index.js)
   **babel-plugin-scoped-element**

```js
module.exports = function ({ types: t }, option) {
  const { prefix = "prefix" } = option;
  const prefixKey = `data-id-${prefix}`;

  return {
    visitor: {
      CallExpression(path) {
        if (
          path.node.callee.object &&
          path.node.callee.object.name === "React" &&
          (path.node.callee.property.name === "createElement" ||
            path.node.callee.property.name === "cloneElement")
        ) {
          const firstArg = path.node.arguments[0];
          // 排除 Fragment
          if (
            t.isMemberExpression(firstArg) &&
            firstArg.object.name === "React" &&
            firstArg.property.name === "Fragment"
          ) {
            return;
          }

          // 排除 title，防止 Helmet 报错
          const excludedTags = ["title"];
          if (t.isStringLiteral(firstArg) && excludedTags.includes(firstArg.value)) {
            return;
          }

          const addPrefix = (props) => {
            // 避免重复添加属性
            if (!props.properties.some((prop) => prop.key.name === prefixKey)) {
              // 添加属性
              const dataPrefixProperty = t.objectProperty(
                t.stringLiteral(prefixKey),
                t.stringLiteral(""),
              );
              props.properties.push(dataPrefixProperty);
            }
          };

          const props = path.node.arguments[1];

          // 如果为对象
          if (props && t.isObjectExpression(props)) {
            addPrefix(props);
            return;
          }

          const addNewProps = () => {
            const props = t.objectExpression([]);
            addPrefix(props);
            path.node.arguments[1] = props;
          };

          // 如果为 null
          if (props && t.isNullLiteral(props)) {
            addNewProps();
            return;
          }

          // 如果为 undefined
          if (props && t.isIdentifier(props) && props.name === "undefined") {
            // 这里好像没有触发过
            addNewProps();
            return;
          }

          // 如果参数不存在
          if (!props) {
            console.log("props 不存在");
            // 这里好像没有触发过
            addNewProps();
            return;
          }

          // 如果为表达式，改造成一个新的 props
          if (t.isIdentifier(props) || t.isExpression(props)) {
            const newProps = t.objectExpression([
              t.spreadElement(props),
              t.objectProperty(t.stringLiteral(prefixKey), t.stringLiteral("")),
            ]);
            // 替换 props
            path.node.arguments[1] = newProps;
            return;
          }

          // 其他情况，目前没有没触发过
          console.log("其他情况", props);
        }
      },
    },
  };
};
```

1. 所有 css 选择器添加 属性约束的实现，参考 @vue/component-compiler-utils 中的 [compileStyle](https://github.com/vuejs/component-compiler-utils/blob/master/lib/stylePlugins/scoped.ts)，借助 postcss 根据不同的选择器为节点添加属性。[使用参考](https://github.com/gaoxiaoliangz/react-scoped-css/blob/main/packages/scoped-css-loader/index.js)
   **scoped-css-loader**

```js
const { compileStyle } = require("@vue/component-compiler-utils");

module.exports = function (source) {
  const { prefix = "prefix" } = this.getOptions();

  // todo
  if (this.resource.indexOf("global-style") > -1) {
    return source;
  }

  const { code, errors } = compileStyle({
    source,
    filename: this.resource,
    id: `data-id-${prefix}`,
    scoped: true,
    trim: true,
  });
  if (errors.length) {
    console.error(errors[0]);
  }
  return code;
};
```

1. 已知问题
   - dangerouslySetInnerHTML 无法通过编译时处理，只有通过全局样式覆盖或运行时时来处理。
   - rc-tabs 添加的节点没有加属性，需排查。
   - 一些全局文件比如 base.css 等加了 scoped 后由于 html 只能添加到 #app 以下，所以 body/html 等元素会失效。因此要采取某种策略解决该问题。
   - 如果要进行样式覆盖时，由于 scss 不支持类似 >>> /deep/ 深度选择，因此需要采取其他策略解决覆盖问题，如注释语法，参考 micro-app。
   - 在 platform 中加入该 loader 后，热更新时偶尔会出现样式错乱问题，webpack loader 热更新有一点问题，需要排查。

方案一和方案二的主要区别在于是否采用 shadow DOM 和虚拟路由，这两个差异导致了 App 接入方式的不同。

总的来说，shadow DOM 的隔离方式是优于 scoped css + namespace css 的，它存在的 react 兼容性问题社区也有相应的解决方案。但是虚拟路由的方式虽然能让 App 达到完全独立，在 url 直观性上较差，且与已有项目的路径相差甚大。

因此，选择采用方案二（对应目标二），并且可以考虑采用 shadow DOM 的方式来进行 css 的隔离。

## 问题

需要注意的一些问题：

1. shadow DOM 可能存在一些未知的兼容性问题（react 事件兼容性问题可解决，主要考虑一些未知的可能存在的兼容性问题）。
2. 采用 js 沙箱形式执行 js 有可能会导致调试变得困难。
3. widget 使用场景的限制：
   - 是否可以约束 widget 不用 document.body 去挂载一些弹窗等，也就是 widget 的节点都不逸出的情况。
   - 是否允许 App 和 Widget 的组件库没有样式前缀等约束，也就是它们之间的可能的影响。
4. scoped css 并不是一个完美的选择，它依赖于使用的技术栈，框架使用的方式，css 的引入方式等。

## 下一步

- [x] 路由分发
- [x] App 加载、卸载
- [x] window 代理
- [x] window 全局变量隔离
- [x] document 代理
- [x] 将所有 App 节点约束到 App 内部
- [x] 通过 window 代理来执行动态添加的 script
- [x] 请求代理
- [x] 应用间通信

## 问题记录

- App
  - react 卸载时，如果单纯的移除节点和监听的事件，而不通过 unmountComponentAtNode 方法卸载的话，会导致代码还在内存中运行，下次 App 进来时仍然会在内存中渲染。暂时没弄明白为什么全局事件都移除了，内存中的 react 还能响应更新。
- shadowDOM
  - 事件冒泡到 document 后，e.target 为 shadowDOM，而不是内部的节点。
- 组件库
  - 搜索弹出组件采用 body 为边界，导致计算的弹窗位置有问题。因为当为子应用时，body 不再与窗口一致。
