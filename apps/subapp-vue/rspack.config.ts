import path from "node:path";
import { fileURLToPath } from "node:url";
import { DefinePlugin, HtmlRspackPlugin, type Configuration } from "@rspack/core";
import { VueLoaderPlugin } from "vue-loader";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5176;
const isDevServer = process.argv.some((arg) => arg === "serve" || arg === "dev");
function resolveAppBasename(): string {
  const raw =
    process.env.APP_BASENAME ??
    (process.env.PAGES_BASE ? `${process.env.PAGES_BASE.replace(/\/?$/, "/")}app/vue` : "/app/vue");
  // 路径拼接期望无尾斜杠；Pages base 如 /micro-frontend/app/vue
  return raw.replace(/\/+$/, "") || "/";
}

const appBasename = resolveAppBasename();

function resolveProductionPublicPath(): string {
  const pagesBase = process.env.PAGES_BASE;
  if (!pagesBase) return "/";
  const normalized = pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`;
  return `${normalized}subapp-vue/`;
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
  entry: "./src/main.ts",
  output: {
    clean: true,
    path: path.join(rootDir, "dist"),
    filename: "main.js",
    cssFilename: "main.css",
    publicPath: isDevServer ? resolveDevPublicPath() : resolveProductionPublicPath(),
    iife: true,
  },
  resolve: {
    extensions: ["...", ".ts", ".vue"],
  },
  module: {
    rules: [
      {
        test: /\.vue$/,
        loader: "vue-loader",
        options: {
          experimentalInlineMatchResource: true,
        },
      },
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        loader: "builtin:swc-loader",
        options: {
          jsc: {
            parser: { syntax: "typescript" },
          },
        },
        type: "javascript/auto",
      },
      {
        test: /\.css$/,
        use: ["vue-style-loader", "css-loader"],
        type: "javascript/auto",
      },
    ],
  },
  optimization: {
    minimize: false,
    splitChunks: false,
    runtimeChunk: false,
  },
  plugins: [
    new VueLoaderPlugin(),
    new HtmlRspackPlugin(htmlPluginOptions),
    new DefinePlugin({
      __APP_BASENAME__: JSON.stringify(appBasename),
      __VUE_OPTIONS_API__: true,
      __VUE_PROD_DEVTOOLS__: false,
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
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
