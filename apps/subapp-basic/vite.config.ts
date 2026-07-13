import { defineConfig } from "vite-plus";

const iifeEntryPath = "/assets/micro-app.js";
const singleSpaHostMarkers = ["single-spa minified message", "__SINGLE_SPA_DEVTOOLS__"];
const singleSpaEsmModulePattern =
  /\/node_modules\/(?:\.pnpm\/single-spa@[^/]+\/node_modules\/)?single-spa\/lib\/esm\/single-spa\.min\.js$/;
const scriptTagPattern = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const iifeSourcePattern = /(?:^|\s)src\s*=\s*(["'])\/assets\/micro-app\.js\1(?=\s|>)/i;

export function rewriteClassicIifeEntry(html: string): string {
  const matches = (html.match(scriptTagPattern) ?? []).filter((scriptTag) => {
    const openingTag = scriptTag.match(/^<script\b[^>]*>/i)?.[0];
    return openingTag ? iifeSourcePattern.test(openingTag) : false;
  });

  if (matches.length === 0) {
    throw new Error(`子应用构建产物缺少脚本入口: ${iifeEntryPath}`);
  }
  if (matches.length > 1) {
    throw new Error(`子应用构建产物包含多个脚本入口: ${iifeEntryPath}`);
  }

  return html.replace(matches[0], `<script src="${iifeEntryPath}"></script>`);
}

export default defineConfig({
  plugins: [
    {
      name: "classic-iife-entry",
      apply: "build",
      generateBundle(_options, bundle) {
        const entry = bundle["assets/micro-app.js"];
        if (!entry || entry.type !== "chunk") {
          throw new Error("子应用构建产物缺少 IIFE 入口: assets/micro-app.js");
        }
        const marker = singleSpaHostMarkers.find((value) => entry.code.includes(value));
        if (marker) {
          throw new Error(`子应用 IIFE 包含宿主编排代码: ${marker}`);
        }
      },
      transformIndexHtml: {
        order: "post",
        handler: rewriteClassicIifeEntry,
      },
    },
  ],
  server: { port: 5174, strictPort: true, cors: true },
  preview: { port: 5174, strictPort: true, cors: true },
  build: {
    target: "es2018",
    cssCodeSplit: false,
    rollupOptions: {
      treeshake: {
        moduleSideEffects(id) {
          return !singleSpaEsmModulePattern.test(id.replaceAll("\\", "/"));
        },
      },
      output: {
        format: "iife",
        entryFileNames: "assets/micro-app.js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
});
