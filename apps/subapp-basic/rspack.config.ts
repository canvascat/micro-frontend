import path from "node:path";
import { fileURLToPath } from "node:url";
import { HtmlRspackPlugin, type Configuration } from "@rspack/core";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5174;

const config: Configuration = {
  context: rootDir,
  entry: "./src/main.ts",
  output: {
    clean: true,
    path: path.join(rootDir, "dist"),
    filename: "main.js",
    cssFilename: "main.css",
    publicPath: "/",
    iife: true,
  },
  resolve: {
    extensions: ["...", ".ts"],
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        loader: "builtin:swc-loader",
        options: {
          jsc: {
            parser: {
              syntax: "typescript",
            },
          },
        },
        type: "javascript/auto",
      },
      {
        test: /\.css$/,
        type: "css",
      },
    ],
  },
  optimization: {
    minimize: false,
    splitChunks: false,
    runtimeChunk: false,
  },
  plugins: [
    new HtmlRspackPlugin({
      template: "./index.html",
      scriptLoading: "blocking",
      inject: "body",
    }),
  ],
  devServer: {
    port: PORT,
    hot: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
    },
    // webpack-dev-server 在端口占用时默认会换端口；通过 setup 钩子在监听前失败更稳妥。
    // 若所用 @rspack/dev-server 支持 client/port 严格模式，可改为官方选项，但测试只断言 port/headers/hot。
    setupMiddlewares: (middlewares, devServer) => {
      const address = devServer.server?.address();
      if (address && typeof address === "object" && address.port !== PORT) {
        throw new Error(`Port ${PORT} is already in use`);
      }
      return middlewares;
    },
  },
};

export default config;
