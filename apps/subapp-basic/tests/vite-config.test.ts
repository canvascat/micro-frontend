import { expect, test } from "vite-plus/test";
import { rewriteClassicIifeEntry } from "../vite.config.ts";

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
