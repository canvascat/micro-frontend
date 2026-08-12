import path from "node:path";
import { fileURLToPath } from "node:url";
import { HtmlRspackPlugin, type Configuration } from "@rspack/core";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5174;
const isProduction = process.env.NODE_ENV === "production";

export const htmlPluginOptions = {
  template: "./index.html",
  scriptLoading: "blocking" as const,
  inject: "body" as const,
};

const config: Configuration = {
  context: rootDir,
  entry: "./src/main.ts",
  output: {
    clean: true,
    path: path.join(rootDir, "dist"),
    filename: "main.js",
    cssFilename: "main.css",
    // 开发期（rspack serve）嵌入主应用（5173）时，HMR/hot-update 请求必须回到子应用自身源，
    // 否则会被浏览器解析为主应用相对路径；生产构建保持根路径 "/"。
    publicPath: isProduction ? "/" : `http://localhost:${PORT}/`,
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
  plugins: [new HtmlRspackPlugin(htmlPluginOptions)],
  devServer: {
    port: PORT,
    hot: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
    },
    // 显式指定 port 时，@rspack/dev-server 在端口被占用时会直接抛出 EADDRINUSE 并退出，
    // 不会像默认行为那样自动换到其他端口，因此无需额外的端口保护逻辑。
  },
};

export default config;
