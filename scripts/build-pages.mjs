#!/usr/bin/env node
/**
 * 组装 GitHub Pages 静态站点：
 *   site/index.html          ← host-basic
 *   site/subapp/index.html   ← subapp-basic
 *
 * 默认按项目页路径 /micro-frontend/ 构建；可用环境变量覆盖：
 *   PAGES_BASE=/micro-frontend/
 *   VITE_SUBAPP_URL=/micro-frontend/subapp/
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pagesBase = normalizeBase(process.env.PAGES_BASE ?? "/micro-frontend/");
const subappUrl = process.env.VITE_SUBAPP_URL ?? `${pagesBase}subapp/`;
const siteDir = join(rootDir, "site");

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

rmSync(siteDir, { recursive: true, force: true });
mkdirSync(siteDir, { recursive: true });

runFilter("micro-frontend", "build");
runFilter("host-basic", "build", {
  PAGES_BASE: pagesBase,
  VITE_SUBAPP_URL: subappUrl,
});
runFilter("subapp-basic", "build", {
  PAGES_BASE: pagesBase,
});

cpSync(join(rootDir, "apps/host-basic/dist"), siteDir, { recursive: true });
mkdirSync(join(siteDir, "subapp"), { recursive: true });
cpSync(join(rootDir, "apps/subapp-basic/dist"), join(siteDir, "subapp"), {
  recursive: true,
});

console.log(`Pages 站点已输出到 ${siteDir}`);
console.log(`  base: ${pagesBase}`);
console.log(`  subapp: ${subappUrl}`);
