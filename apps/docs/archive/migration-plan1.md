# 微前端修改（方案一）

##  Demo 地址

- 当 platform 登录时才有登录 token

## Base 修改

1.  micro-frontend 内部改造，主要影响 Platform 中 App 注册加载切换等。
1.   应用间通信使用 @host/sdk 的 EventListener.on/trigger 方法。原来的 microFe 上的事件通知改为这两个方法。
1.  请求 默认 baseUrl 由 ../  改为 /，让 api 直接访问绝对路径。
1.  移除原有的 RemoteComponent ，改为 micro-frontend 中的新的 RemoteComponent。
1.  增加 getGlobalData 和 setGlobalData 用于 app/platform 间共享数据。

## Shared 修改

TODO: 使用新的 base/platform 对开发环境进行改造。

1. 移除 config.service.ts
1. 移除 WidgetComponent
1. 移除 microFe

## Widget 修改

### 打包修改

widget 采用 js 沙箱 + shadowDOM 形式隔离，此时不再需要联邦模块，故 widget 采用 umd 形式进行加载。

1. 移除联邦模块，改用 umd 形式。
1. 共享 React/ReactDOM 依赖。
1. 移除 scss 前缀设置。

```js
const webpackMerge = require("webpack-merge");
const baseConfig = require("./webpack.base");
const path = require("path");

module.exports = (env, mode) => {
  const webpackConfig = baseConfig(env, "production");
  const appName = env.appName;

  const replaceConfig = {
    entry: {
      index: `./widgets/${appName}/index.ts`,
    },
    output: {
      path: path.resolve(__dirname, `../dist/${appName}/`),
      publicPath: mode === "development" ? "/widget/" : "auto",
      filename: "widget.js",
      library: "widget", // 所有 widget 名称统一导出为 widget。
      libraryTarget: "umd",
      clean: true,
    },
    externals: {
      react: "React",
      "react-dom": "ReactDOM",
    },
  };

  const config = webpackMerge.mergeWithRules({
    output: "replace",
    externals: "replace",
    devtool: "replace",
    module: {
      rules: {
        test: "match",
        use: "replace",
      },
    },
  })(webpackConfig, replaceConfig);

  return config;
};
```

### Widget 修改

1.   widget 中加载 widget 采用新的 micro-frontend 进行加载，升级 @host/sdk 即可。
1.  microFe 的事件消息通知改为 @host/sdk 中 subscribeEvent/publishEvent 函数。
1.  ConfigProvider 移除前缀设置。
1.  注意：widget 中的 design 与 app 不再共享，那么 widget 是无法拿到 app 的 ConfigContext。如果需要传递其他参数，需要进行额外处理。

### 开发调试修改

TODO

### Widget 使用修改

使用方式与之前完成相同，只是 RemoteComponent 的引入路径改为直接从 @host/sdk 引入。另外参数名称未变，但是含义与之前不同。

```js
<RemoteComponent
  file={Utils.Path.combine(context.sharedState.currentAppPath, "widget/widget.js")} // 路径依旧采用先前的路径，host 采用当前浏览器访问的 host 即 platform 的 host。
  name="widget" // 该名称会以 umd 的形式挂在到全局变量当中。通过该名称能访问到对应的模块。
  componentName={componentName}
  content="component"
  componentProps={others}
/>
```

## App 修改

###  打包修改

1. 打包移除联邦模块，改为 html entry 启动。
   webpack.prod.js

```js
const path = require('path');
const webpackMerge = require('webpack-merge');
const devConfig = require('@host/tools/lib/build/webpack.dev.js');
const prodConfig = require('@host/tools/lib/build/webpack.prod.js');

const ReactRefreshWebpackPlugin = require('@pmmmwi'n'dh/react-refresh-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

const { getDevServerConfig } = require('./dev-server');
const { portFinder } = require('./port-finder');

module.exports = portFinder().then((port) => (env, argv) => {
  const appName = 'demo-agent';
  const srcPath = path.resolve(__dirname, '../src');
  const outDir = '../dist/agent';

  const isDevelopment = argv.mode === 'development'
  const baseConfig = isDevelopment ? devConfig(srcPath) : prodConfig(srcPath);
  const sassOptions = {
    variables: {
      'qtc-prefix-variable': '',
      'qtc-prefix': 'qtc'
    }
  };

  const webpackConfig = {
    output: {
	  publicPath: isDevelopment ? '/' : 'auto'  // 开发环境下需要设置 publicPath，否则静态资源路径会存在问题。
      path: path.resolve(srcPath, outDir),
      uniqueName: appName
    },

    resolve: {
      alias: {
        '@shared': path.resolve(__dirname, '../node_modules/@host/ms-shared/lib'),
        '@application': path.resolve(__dirname, '../src/application'),
        '@components': path.resolve(__dirname, '../src/components'),
        '@services': path.resolve(__dirname, '../src/services'),
        '@styles': path.resolve(__dirname, '../src/styles'),
        '@utils': path.resolve(__dirname, '../src/utils'),
        '@assets': path.resolve(__dirname, '../src/assets'),
        '@exports': path.resolve(__dirname, '../src/exports'),
        '@i18n': path.resolve(__dirname, '../src/i18n'),
        '@config': path.resolve(__dirname, '../src/config'),
      }
    },

    optimization: {
      runtimeChunk: false
    },

    module: {
      rules: [
        {
          test: /\.scss$/,
          use: [
            {
              loader: require.resolve('@host/tools/lib/build/loader/sass-inject-loader.js'),
              options: sassOptions
            }
          ]
        },
        {
          test: /node_modules[\\/]+(@remix-run|react-virtualized-auto-sizer|rc-input-number)/,
          use: [
            {
              loader: 'babel-loader',
              options: {
                presets: [
                  [
                    '@babel/preset-env',
                    {
                      targets: { chrome: '54' },
                      useBuiltIns: 'usage',
                      corejs: 3
                    }
                  ]
                ]
              }
            }
          ]
        }
      ]
    },

    plugins: [
      new CopyWebpackPlugin({
        patterns: [
          { from: path.resolve(srcPath, './assets/app-icon'), to: 'app-icon', noErrorOnMissing: true },
          { from: path.resolve(srcPath, './assets/document'), to: 'document', noErrorOnMissing: true }
        ]
      })
    ]
  };

  let config = webpackMerge.mergeWithCustomize({
    customizeArray: webpackMerge.unique(
      'plugins',
      ['CopyWebpackPlugin'],
      (plugin) => plugin.constructor && plugin.constructor.name
    ),
    customizeObject: webpackMerge.customizeObject({
      optimization: 'replace'
    })
  })(baseConfig, webpackConfig);

  if (argv.mode === 'development') {
    config.devServer = Object.assign(config.devServer, getDevServerConfig({ port }));
    config.plugins.push(new ReactRefreshWebpackPlugin());
  }

  return config;
});
```

1. 【App 暂不移除，移除后会影响到测试人员】组件库 scss 前缀配置改为正常的组件库前缀，不需要额外附加 app 前缀（见上面 webpack 配置）。
1. 移除 i18n 的打包配置。i18n 本地化改为 import 直接导入（见上面 webpack 配置），并且 tsconfig.json 需要增加 i18n 和 config 的路径配置。
1. 移除 entry.ts，入口文件改为  index.tsx 文件。

```js
import { AppStarter } from '@application/app-starter';
import { Startup } from '@host/sdk';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import React from 'react';

import './styles/index.scss';

import ReactDOM from 'react-dom';
import { App } from './app';

// dayjs 扩展插件
dayjs.extend(utc);
dayjs.extend(timezone);

// import all svg icons
const requireAll = (context: any) => context.keys().map(context);
const iconContext = require.context('./assets/icon', true, /\.svg$/);
requireAll(iconContext);

const appStarter = new AppStarter();
Startup.start(appStarter, <App />, '.app');
```

### App 修改

1. 修改 widget 的使用，同 Widget 的使用修改。只需要升级 @host/sdk 即可。

1. WidgetComponent  被移除，统一使用 RemoteComponent

![image2024-2-23_18-2-23.png](./attachments/image2024-2-23_18-2-23.png)

1. index.ts 文件修改（同 App 打包中的修改），移除 entry.ts，使用 html-entry 的形式运行 app。

![image2024-2-23_18-2-51.png](./attachments/image2024-2-23_18-2-51.png)

1. ConfigProvider 移除 prefixCls 前缀设置。

![image2024-2-23_18-3-19.png](./attachments/image2024-2-23_18-3-19.png)

1. platform 透传的属性修改。

1. 移除 ConfigService，config.json 改为本地 import 导入。
1. 移除 ConfigService，getLocaleResource 改为本地 import 导入。
1. navigation 通过 app.storage 进行读取。其余参数通过 @host/sdk 中的 getGlobalData 函数获取。
1. microFe 事件监听发布方法移除，改为 @host/sdk 中 EventListener.on/trigger 函数进行事件的监听和发布。

以上内容大部分需要在 application/app-starter.ts 中修改：
**application/app-starter.ts**

```js
import { Application, Starter } from '@host/sdk/lib';
import { ServiceHelper } from '@shared';
import appConfig from '../config/config.json';
import appNavigations from '../config/navigation.json';
import { AppContext } from './app-context';

export class AppStarter extends Starter {
  // 获取App初始化必要的信息
  beforeInit() {
    return { appConfig };
  }

  // 完成App启动前必要的设置
  beforeStart(app: Application) {
    // 设置Context的自定义实现
    const context = new AppContext();
    app.setContext<AppContext>(context);

    const params = app.storage.get(appConfig.appId);
    context.navigationManager.setNavigations(
      params?.navigation ?? appNavigations.navigation ?? [],
      app.config.basename
    );

    // 设置Service的统一处理
    const serviceHelper = new ServiceHelper(app.apiService, context);
    serviceHelper.setAuthToken();
    serviceHelper.refreshTokenWhenTokenExpired();
    serviceHelper.showMessageOnFail(app.translator);

    // 初始化国际化信息
    const locale = app.storage.get('i18n', 'locale');
    app.config.locale = locale || app.config.locale;
    app.translator.append(locale, app.storage.get('i18n_osLocaleData'));
  }
}
```

1. config.json 中 baseUrl 改为 / 。

![image2024-2-23_18-7-22.png](./attachments/image2024-2-23_18-7-22.png)

1. 下载函数中，使用 new MouseEvent() 时，不要传递 view 参数（如果用到了需要手动移除），因为传入的 view 必须是 window，但是 app 中的 window 是一个 Proxy 对象。

![image2024-3-1_16-22-28.png](./attachments/image2024-3-1_16-22-28.png)

1. App 内部的节点都包括在自身的根节点内，并且 document 也是自身根节点。因此使用 docment.querySelector 等方法查询时，不要查询外部的节点，比如查询 platfom 的节点。

![image2024-3-1_16-25-45.png](./attachments/image2024-3-1_16-25-45.png)

1. index.html 中移除 app-loading 相关内容，保留根节点即可。

 

![image2024-3-1_16-48-10.png](./attachments/image2024-3-1_16-48-10.png)

### 调试修改

1. 修改 dev-server.js，代理 platform 到线上 platform：

![image2024-2-26_17-9-35.png](./attachments/image2024-2-26_17-9-35.png)

1. 修改 dev-server.js，代理 app 到本地 app

![image2024-2-26_17-8-22.png](./attachments/image2024-2-26_17-8-22.png)

## Platform 修改

1. 移除 platform 组件库样式前缀和 ConfigProvider 前缀
1. 移除 microFe，使用 base 中的事件函数代替。
1. App 注册加载切换方式变化：

1. app 注册时，file 改为 url，为 app 的部署地址。
1. app 注册时，不再传参到 app。比如 config.json/i18n 等等都由 app 自己拥有。但是 navigations 比较特殊，需要 platform 通过 app.storage 存到本地，然后 app 运行时读取。

<!-- TOC -->
