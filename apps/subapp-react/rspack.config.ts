import path from "node:path";
import { fileURLToPath } from "node:url";
import { DefinePlugin, HtmlRspackPlugin, type Configuration } from "@rspack/core";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5175;
const isDevServer = process.argv.some((arg) => arg === "serve" || arg === "dev");
function resolveAppBasename(): string {
  const raw =
    process.env.APP_BASENAME ??
    (process.env.PAGES_BASE
      ? `${process.env.PAGES_BASE.replace(/\/?$/, "/")}app/react`
      : "/app/react");
  // React Router / 路径拼接期望无尾斜杠；Pages base 如 /micro-frontend/app/react
  return raw.replace(/\/+$/, "") || "/";
}

const appBasename = resolveAppBasename();

function resolveProductionPublicPath(): string {
  const pagesBase = process.env.PAGES_BASE;
  if (!pagesBase) return "/";
  const normalized = pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`;
  return `${normalized}subapp-react/`;
}

function resolveDevPublicPath(): string {
  if (process.env.PAGES_BASE) return resolveProductionPublicPath();
  return `http://localhost:${PORT}/`;
}

export const htmlPluginOptions = {
  template: "./index.html",
  scriptLoading: "blocking" as const,
  inject: "body" as const,
};

const config: Configuration = {
  context: rootDir,
  entry: "./src/main.tsx",
  output: {
    clean: true,
    path: path.join(rootDir, "dist"),
    filename: "main.js",
    cssFilename: "main.css",
    publicPath: isDevServer ? resolveDevPublicPath() : resolveProductionPublicPath(),
    iife: true,
  },
  resolve: {
    extensions: ["...", ".tsx", ".ts"],
  },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        loader: "builtin:swc-loader",
        options: {
          jsc: {
            parser: { syntax: "typescript", tsx: true },
            transform: { react: { runtime: "automatic" } },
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
    new HtmlRspackPlugin(htmlPluginOptions),
    new DefinePlugin({
      __APP_BASENAME__: JSON.stringify(appBasename),
    }),
  ],
  devServer: {
    port: PORT,
    hot: true,
    historyApiFallback: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
    },
  },
};

export default config;
