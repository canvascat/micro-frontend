import { readFile } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import subappConfigModule, { htmlPluginOptions } from "../rspack.config.ts";

type RspackConfig = {
  output?: {
    filename?: string;
    iife?: boolean;
    module?: boolean;
  };
  optimization?: {
    minimize?: boolean;
    splitChunks?: boolean | object;
    runtimeChunk?: boolean | object;
  };
  devServer?: {
    port?: number;
    headers?: Record<string, string>;
    hot?: boolean;
  };
  plugins?: unknown[];
};

async function resolveConfig(): Promise<RspackConfig> {
  const exported = subappConfigModule as
    | RspackConfig
    | (() => Promise<RspackConfig> | RspackConfig);
  return typeof exported === "function" ? await exported() : exported;
}

async function readPackageJson(path: URL): Promise<{ scripts: Record<string, string> }> {
  return JSON.parse(await readFile(path, "utf8")) as { scripts: Record<string, string> };
}

test("根 dev 只预构建运行时后并行启动应用", async () => {
  const rootPackage = await readPackageJson(new URL("../../../package.json", import.meta.url));

  expect(rootPackage.scripts.dev).toBe(
    "vp run micro-frontend#build && vp run -F ./apps/* --parallel dev",
  );
});

test("子应用 scripts 使用 rspack serve/build/preview", async () => {
  const subappPackage = await readPackageJson(new URL("../package.json", import.meta.url));

  expect(subappPackage.scripts.dev).toBe("rspack serve");
  expect(subappPackage.scripts.build).toBe("tsc --noEmit && rspack build");
  expect(subappPackage.scripts.preview).toBe("rspack preview");
});

test("子应用开发服务固定 5174 并允许跨域加载", async () => {
  const subappConfig = await resolveConfig();

  expect(subappConfig.devServer?.port).toBe(5174);
  expect(subappConfig.devServer?.headers?.["Access-Control-Allow-Origin"]).toBe("*");
  expect(subappConfig.devServer?.hot).toBe(true);
});

test("HTML 入口使用阻塞式脚本加载，避免运行时按 defer/module 语义解析", () => {
  expect(htmlPluginOptions.scriptLoading).toBe("blocking");
});

test("子应用构建为未压缩的单文件经典 IIFE 产物", async () => {
  const subappConfig = await resolveConfig();

  expect(subappConfig.optimization?.minimize).toBe(false);
  expect(subappConfig.optimization?.splitChunks).toBe(false);
  expect(subappConfig.optimization?.runtimeChunk).toBe(false);
  expect(subappConfig.output?.filename).toBe("main.js");
  expect(subappConfig.output?.iife).toBe(true);
  expect(subappConfig.output?.module).not.toBe(true);
});
