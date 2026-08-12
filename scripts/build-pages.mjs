#!/usr/bin/env node
/**
 * 组装 GitHub Pages 静态站点：
 *   site/index.html
 *   site/subapp/
 *   site/subapp-react/
 *   site/subapp-vue/
 *   site/docs/
 */
import { cpSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pagesBase = normalizeBase(process.env.PAGES_BASE ?? "/micro-frontend/");
const siteDir = join(rootDir, "site");

const urls = {
  basic: process.env.VITE_SUBAPP_URL ?? `${pagesBase}subapp/`,
  react: process.env.VITE_SUBAPP_REACT_URL ?? `${pagesBase}subapp-react/`,
  vue: process.env.VITE_SUBAPP_VUE_URL ?? `${pagesBase}subapp-vue/`,
  docs: process.env.VITE_DOCS_URL ?? `${pagesBase}docs/`,
};

function normalizeBase(base) {
  const withLeading = base.startsWith("/") ? base : `/${base}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

function run(command, args, env = {}) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, ...env },
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runFilter(filter, script, env = {}) {
  run("pnpm", ["--filter", filter, "run", script], env);
}

function copyApp(name, destName) {
  const dest = join(siteDir, destName);
  mkdirSync(dest, { recursive: true });
  cpSync(join(rootDir, `apps/${name}/dist`), dest, { recursive: true });
}

rmSync(siteDir, { recursive: true, force: true });
mkdirSync(siteDir, { recursive: true });

runFilter("micro-frontend", "build");
runFilter("host-basic", "build", {
  PAGES_BASE: pagesBase,
  VITE_SUBAPP_URL: urls.basic,
  VITE_SUBAPP_REACT_URL: urls.react,
  VITE_SUBAPP_VUE_URL: urls.vue,
  VITE_DOCS_URL: urls.docs,
});
runFilter("subapp-basic", "build", { PAGES_BASE: pagesBase });
runFilter("subapp-react", "build", {
  PAGES_BASE: pagesBase,
  // 无尾斜杠，与 host joinBase('app/react') 在 Pages 下一致：/micro-frontend/app/react
  APP_BASENAME: `${pagesBase}app/react`.replace(/\/+$/, ""),
});
runFilter("subapp-vue", "build", {
  PAGES_BASE: pagesBase,
  APP_BASENAME: `${pagesBase}app/vue`.replace(/\/+$/, ""),
});
runFilter("docs", "build", { PAGES_BASE: pagesBase });

cpSync(join(rootDir, "apps/host-basic/dist"), siteDir, { recursive: true });
// GitHub Pages history 回退：未知路径走 404.html
copyFileSync(join(siteDir, "index.html"), join(siteDir, "404.html"));
copyApp("subapp-basic", "subapp");
copyApp("subapp-react", "subapp-react");
copyApp("subapp-vue", "subapp-vue");
copyApp("docs", "docs");

console.log(`Pages 站点已输出到 ${siteDir}`);
console.log(`  base: ${pagesBase}`);
console.log(`  basic: ${urls.basic}`);
console.log(`  react: ${urls.react}`);
console.log(`  vue: ${urls.vue}`);
console.log(`  docs: ${urls.docs}`);
