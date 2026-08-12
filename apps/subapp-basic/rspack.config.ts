import path from "node:path";
import { fileURLToPath } from "node:url";
import { HtmlRspackPlugin, type Configuration } from "@rspack/core";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5174;
const isDevServer = process.argv.some((arg) => arg === "serve" || arg === "dev");

function resolveProductionPublicPath(): string {
  const pagesBase = process.env.PAGES_BASE;
  if (!pagesBase) return "/";
  const normalized = pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`;
  return `${normalized}subapp/`;
}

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
    // 开发服务嵌入主应用时 HMR 必须回到子应用源；构建产物按 PAGES_BASE（缺省为 "/"）。
    publicPath: isDevServer ? `http://localhost:${PORT}/` : resolveProductionPublicPath(),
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
