import { readFile } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import subappConfig, { rewriteClassicIifeEntry } from "../vite.config.ts";

async function readPackageJson(path: URL): Promise<{ scripts: Record<string, string> }> {
  return JSON.parse(await readFile(path, "utf8")) as { scripts: Record<string, string> };
}

test("根 dev 在启动应用前依次构建运行时和子应用", async () => {
  const rootPackage = await readPackageJson(new URL("../../../package.json", import.meta.url));

  expect(rootPackage.scripts.dev).toBe(
    "vp run micro-frontend#build && vp run subapp-basic#build && vp run -F ./apps/* --parallel dev",
  );
});

test("子应用 dev 使用构建产物预览服务", async () => {
  const subappPackage = await readPackageJson(new URL("../package.json", import.meta.url));

  expect(subappPackage.scripts.dev).toBe("vp preview");
});

test("子应用预览服务固定 5174 并允许跨域加载", () => {
  expect(subappConfig.preview).toEqual({ port: 5174, strictPort: true, cors: true });
});

test("属性顺序变化时仍将 IIFE 入口改为经典脚本", () => {
  const html = `
    <head>
      <script defer src='/assets/micro-app.js' crossorigin type="module"></script>
    </head>
  `;

  expect(rewriteClassicIifeEntry(html)).toContain('<script src="/assets/micro-app.js"></script>');
});

test("缺少 IIFE 入口时抛出构建错误", () => {
  const html = '<script data-src="/assets/micro-app.js"></script>';

  expect(() => rewriteClassicIifeEntry(html)).toThrowError(
    "子应用构建产物缺少脚本入口: /assets/micro-app.js",
  );
});

test("存在多个 IIFE 入口时抛出构建错误", () => {
  const html = `
    <script type="module" src="/assets/micro-app.js"></script>
    <script src='/assets/micro-app.js' crossorigin></script>
  `;

  expect(() => rewriteClassicIifeEntry(html)).toThrowError(
    "子应用构建产物包含多个脚本入口: /assets/micro-app.js",
  );
});
