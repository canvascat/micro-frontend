# subapp-basic 迁移至 Rspack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `apps/subapp-basic` 的 `dev` / `build` / `preview` 统一切到 Rspack，使开发与生产均交付可被当前微前端运行时加载的经典单文件 IIFE。

**Architecture:** 子应用用 `@rspack/cli` + `HtmlRspackPlugin` 产出 HTML 入口与阻塞式经典脚本；CSS 抽成独立 stylesheet。`vp check` / Vitest 保留。根 `dev` 只预构建 `micro-frontend`，再并行启动 host（Vite）与 subapp（`rspack serve`）。

**Tech Stack:** `@rspack/core` / `@rspack/cli` / `@rspack/dev-server` ^2、TypeScript、Vite+（仅 check/test）、pnpm catalog、Vitest via `vite-plus/test`

## Global Constraints

- 子应用产物必须是经典脚本（无 `type="module"`），`scriptLoading: 'blocking'`
- 单入口 JS（如 `main.js`），`splitChunks` / `runtimeChunk` 关闭，`output.iife: true`，不启用 `output.module`
- 开发与预览端口固定 `5174`，占用即失败；响应头允许 CORS
- 生产 `minimize: false`
- 不迁移 `host-basic` / `packages/micro-frontend`；不引入 Rsbuild；不改 `micro-app` 协议
- commit message 使用简体中文

## File Structure

| 文件                                                                 | 职责                                       |
| -------------------------------------------------------------------- | ------------------------------------------ |
| `apps/subapp-basic/rspack.config.ts`                                 | Rspack 打包、devServer、HTML/CSS/IIFE 契约 |
| `apps/subapp-basic/vitest.config.ts`                                 | 仅用于 `vp test` 发现配置测试              |
| `apps/subapp-basic/package.json`                                     | scripts 与 Rspack 依赖                     |
| `apps/subapp-basic/index.html`                                       | HTML 模板（无手写 module 脚本）            |
| `apps/subapp-basic/tsconfig.json`                                    | include 改为 rspack/vitest 配置            |
| `apps/subapp-basic/tests/rspack-config.test.ts`                      | 契约测试（替换 vite-config 测试）          |
| `pnpm-workspace.yaml`                                                | catalog 增加 Rspack 版本                   |
| `package.json`（根）                                                 | 去掉子应用预构建                           |
| `README.md`、`packages/micro-frontend/README.md`                     | 文档改为 Rspack                            |
| 删除 `apps/subapp-basic/vite.config.ts`、`tests/vite-config.test.ts` | 移除 Vite 打包配置                         |

---

### Task 1: 先写失败的契约测试

**Files:**

- Create: `apps/subapp-basic/tests/rspack-config.test.ts`
- Create: `apps/subapp-basic/vitest.config.ts`
- Modify: `apps/subapp-basic/package.json`（仅加 `"test": "vp test"`，其余 scripts 本任务先不动）
- Delete: `apps/subapp-basic/tests/vite-config.test.ts`

**Interfaces:**

- Consumes: 尚不存在的 `../rspack.config.ts` 默认导出（同步 `Configuration` 或 `() => Promise<Configuration>`）
- Produces: 锁定 scripts、`devServer`、IIFE/单文件、根 `dev` 的断言

- [ ] **Step 1: 添加 vitest 配置与 test script**

`apps/subapp-basic/vitest.config.ts`:

```ts
import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
```

在 `apps/subapp-basic/package.json` 的 `scripts` 中增加：

```json
"test": "vp test"
```

- [ ] **Step 2: 写入新契约测试并删除旧测试**

创建 `apps/subapp-basic/tests/rspack-config.test.ts`:

```ts
import { readFile } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import subappConfigModule from "../rspack.config.ts";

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

test("子应用构建为未压缩的单文件经典 IIFE 产物", async () => {
  const subappConfig = await resolveConfig();

  expect(subappConfig.optimization?.minimize).toBe(false);
  expect(subappConfig.optimization?.splitChunks).toBe(false);
  expect(subappConfig.optimization?.runtimeChunk).toBe(false);
  expect(subappConfig.output?.filename).toBe("main.js");
  expect(subappConfig.output?.iife).toBe(true);
  expect(subappConfig.output?.module).not.toBe(true);
});
```

删除 `apps/subapp-basic/tests/vite-config.test.ts`。

- [ ] **Step 3: 运行测试确认失败**

Run:

```powershell
vp run subapp-basic#test
```

Expected: FAIL（缺少 `rspack.config.ts`，和/或 scripts / 根 `dev` 仍是旧值）

- [ ] **Step 4: Commit**

```bash
git add apps/subapp-basic/tests/rspack-config.test.ts apps/subapp-basic/vitest.config.ts apps/subapp-basic/package.json
git rm apps/subapp-basic/tests/vite-config.test.ts
git commit -m "$(cat <<'EOF'
test: 将子应用契约测试改为面向 Rspack

EOF
)"
```

---

### Task 2: 接入 Rspack 配置与脚本（使测试通过）

**Files:**

- Create: `apps/subapp-basic/rspack.config.ts`
- Modify: `apps/subapp-basic/package.json`
- Modify: `apps/subapp-basic/index.html`
- Modify: `apps/subapp-basic/tsconfig.json`
- Modify: `pnpm-workspace.yaml`
- Modify: `package.json`（根）
- Delete: `apps/subapp-basic/vite.config.ts`

**Interfaces:**

- Consumes: Task 1 的断言契约
- Produces: 可 `rspack serve` / `rspack build` / `rspack preview` 的子应用；默认导出配置对象供测试读取

- [ ] **Step 1: 在 catalog 注册 Rspack 依赖**

修改 `pnpm-workspace.yaml` 的 `catalog`，增加：

```yaml
"@rspack/cli": ^2.1.9
"@rspack/core": ^2.1.9
"@rspack/dev-server": ^2.2.0
```

- [ ] **Step 2: 更新子应用 package.json**

`apps/subapp-basic/package.json` 完整 scripts / devDependencies 目标形态：

```json
{
  "name": "subapp-basic",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "rspack serve",
    "preview": "rspack preview",
    "build": "tsc --noEmit && rspack build",
    "check": "vp check",
    "test": "vp test"
  },
  "dependencies": {
    "lucide": "catalog:",
    "micro-frontend": "workspace:*"
  },
  "devDependencies": {
    "@rspack/cli": "catalog:",
    "@rspack/core": "catalog:",
    "@rspack/dev-server": "catalog:",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vite-plus": "catalog:"
  }
}
```

Run:

```powershell
vp install
```

Expected: 安装成功，lockfile 更新。

- [ ] **Step 3: 编写 `rspack.config.ts`**

创建 `apps/subapp-basic/rspack.config.ts`:

```ts
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HtmlRspackPlugin, type Configuration } from "@rspack/core";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5174;

const config: Configuration = {
  context: rootDir,
  entry: "./src/main.ts",
  output: {
    clean: true,
    path: path.join(rootDir, "dist"),
    filename: "main.js",
    cssFilename: "main.css",
    publicPath: "/",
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
  plugins: [
    new HtmlRspackPlugin({
      template: "./index.html",
      scriptLoading: "blocking",
      inject: "body",
    }),
  ],
  devServer: {
    port: PORT,
    hot: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
    },
    // webpack-dev-server 在端口占用时默认会换端口；通过 setup 钩子在监听前失败更稳妥。
    // 若所用 @rspack/dev-server 支持 client/port 严格模式，可改为官方选项，但测试只断言 port/headers/hot。
    setupMiddlewares: (middlewares, devServer) => {
      const address = devServer.server?.address();
      if (address && typeof address === "object" && address.port !== PORT) {
        throw new Error(`Port ${PORT} is already in use`);
      }
      return middlewares;
    },
  },
};

export default config;
```

说明：

- 若 `setupMiddlewares` 在「已换端口之后」才触发、无法阻止占用，则改为在 `package.json` 的 `dev`/`preview` 外包一层端口探测脚本；契约测试仍只断言 `devServer.port === 5174` 与 CORS header。
- 不要把 `micro-frontend` 标为 `externals`，必须打进 IIFE。

- [ ] **Step 4: 更新 HTML 模板与 tsconfig，删除 vite.config**

`apps/subapp-basic/index.html`（去掉 module 脚本，交给 HtmlRspackPlugin 注入）：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>基础子应用</title>
  </head>
  <body>
    <main id="subapp-root" aria-live="polite"></main>
  </body>
</html>
```

`apps/subapp-basic/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2018",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "moduleDetection": "force",
    "types": ["vite/client"],
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "noEmit": true,
    "strict": true,
    "skipLibCheck": true
  },
  "include": ["src", "rspack.config.ts", "vitest.config.ts", "tests"]
}
```

删除 `apps/subapp-basic/vite.config.ts`。

根 `package.json` 的 `scripts.dev` 改为：

```json
"dev": "vp run micro-frontend#build && vp run -F ./apps/* --parallel dev"
```

- [ ] **Step 5: 跑测试直至通过**

Run:

```powershell
vp run subapp-basic#test
```

Expected: PASS（4 个测试）

若因 `rspack.config.ts` 类型或 `devServer.setupMiddlewares` 类型报错，做最小修正，但不得削弱 Task 1 的断言。

- [ ] **Step 6: 验证构建产物形态**

Run:

```powershell
vp run micro-frontend#build
vp run subapp-basic#build
```

然后检查：

```powershell
rg -n "type=\"module\"|type='module'" apps/subapp-basic/dist/index.html
rg -n "<script" apps/subapp-basic/dist/index.html
rg -n "micro-app" apps/subapp-basic/dist/main.js
```

Expected:

- `index.html` 无 `type="module"`
- 存在普通 `<script ... src="/main.js"`（或等价 `main.js`）
- `main.js` 含 `micro-app` / 生命周期注册相关代码
- 存在 `main.css`（或 HTML 中有对应 stylesheet link）

- [ ] **Step 7: Commit**

```bash
git add apps/subapp-basic pnpm-workspace.yaml pnpm-lock.yaml package.json
git commit -m "$(cat <<'EOF'
feat: 将 subapp-basic 的开发与构建切换为 Rspack

EOF
)"
```

---

### Task 3: 更新文档并做完整验收

**Files:**

- Modify: `README.md`
- Modify: `packages/micro-frontend/README.md`

**Interfaces:**

- Consumes: Task 2 已落地的 Rspack 工作流
- Produces: 与实现对齐的中文使用说明

- [ ] **Step 1: 更新根 README 本地开发描述**

将「先构建 `micro-frontend` 包和子应用，再并行启动主应用开发服务与子应用产物预览服务」改为体现：

- 先构建 `micro-frontend`
- 并行启动主应用 Vite `dev` 与子应用 `rspack serve`
- 子应用由 Rspack 在开发期直接提供经典 IIFE HTML 入口

保留端口 `5173` / `5174` 与 Hash 路由说明。

- [ ] **Step 2: 更新运行时 README 构建说明**

将 `packages/micro-frontend/README.md` 中：

> `apps/subapp-basic` 的 Vite+ 配置将入口构建为 IIFE…

改为说明 `apps/subapp-basic` 使用 Rspack 构建/开发服务，产出经典脚本入口与普通 `<script src>`。

- [ ] **Step 3: 完整验证**

Run:

```powershell
vp run ready
```

Expected: check、各包 test、递归 build 全部通过。

可选联调：

```powershell
vp run dev
```

浏览器打开 `http://localhost:5173/#/app/basic`，确认子应用挂载、计数器与主子消息可用。

- [ ] **Step 4: Commit**

```bash
git add README.md packages/micro-frontend/README.md
git commit -m "$(cat <<'EOF'
docs: 更新子应用 Rspack 开发与构建说明

EOF
)"
```

---

## Spec coverage checklist

| Spec 要求                                          | Task                         |
| -------------------------------------------------- | ---------------------------- |
| subapp `dev`+`build` 均 Rspack                     | Task 2                       |
| 根 `dev` 去掉子应用预构建                          | Task 2                       |
| 保留 `vp check` / Vitest                           | Task 1–2                     |
| `@rspack/cli` + HtmlRspackPlugin + 单文件 IIFE     | Task 2                       |
| 端口 5174 + CORS                                   | Task 1–2                     |
| `minimize: false`                                  | Task 1–2                     |
| 替换配置测试                                       | Task 1                       |
| 更新 README                                        | Task 3                       |
| 验收 build HTML 无 module、ready、联调             | Task 2 Step 6、Task 3 Step 3 |
| 非目标（不迁 host/运行时、不上 Rsbuild、不改协议） | 全任务遵守                   |

## Self-review notes

- 无 TBD/占位步骤；依赖版本已写明
- 测试先于实现（Task 1 → Task 2）
- `rspack preview` 需要 `@rspack/dev-server`，已列入 dependencies
- 端口严格占用若 `setupMiddlewares` 不够，允许改为启动脚本探测，但不改测试契约中的 `port`/`headers`/`hot` 断言
