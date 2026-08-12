# 子应用 subapp-basic 迁移至 Rspack 设计

**日期：** 2026-08-12  
**状态：** 已确认  
**范围：** 仅 `apps/subapp-basic` 的打包与开发服务；`host-basic` 与 `packages/micro-frontend` 仍使用 Vite+。

## 背景与目标

当前微前端运行时通过 HTML 入口加载子应用，用 `fetch` 拉取脚本文本并在沙箱中以经典脚本方式执行，因此子应用产物必须是 **IIFE 经典脚本**，不能依赖浏览器原生 ESM module graph。

Vite `dev` 始终提供原生 ESM，与运行时契约不匹配；`build` 虽可配置 IIFE，但开发/生产路径不一致。将子应用的 `dev` / `build` / `preview` 统一切到 Rspack，使开发期也能直接服务经典脚本。

## 决策摘要

| 决策点          | 选择                                                           |
| --------------- | -------------------------------------------------------------- |
| 覆盖范围        | 子应用 `dev` + `build` 均用 Rspack                             |
| 根 `dev` 工作流 | 去掉子应用预构建；仅先 build 运行时包，再并行启动 apps         |
| 工具边界        | Rspack 负责打包与开发服务；`vp check` / Vitest 保留            |
| 实现形态        | `@rspack/cli` + `HtmlRspackPlugin` + 单文件 IIFE（非 Rsbuild） |

## 架构

```
vp run dev
  ├─ micro-frontend#build          （Vite+/库构建，不变）
  └─ parallel
       ├─ host-basic: vp dev       （Vite，5173）
       └─ subapp-basic: rspack serve （Rspack IIFE，5174 + CORS）
```

子应用交付契约不变：

1. 完整 HTML 入口（默认 `http://localhost:5174/`）
2. HTML 中为普通 `<script src="...">`（`scriptLoading: 'blocking'`，无 `type="module"`）
3. 单入口 JS，IIFE 包装，通过 `defineMicroAppLifecycle()` 注册 `micro-app`
4. CSS 以独立 stylesheet 形式出现在 HTML 中，供运行时解析

## 配置与脚本

### 新增 `apps/subapp-basic/rspack.config.ts`

- `entry`: `./src/main.ts`
- `HtmlRspackPlugin`：以现有 `index.html` 为模板；移除手写 module 脚本，由插件注入
- `scriptLoading: 'blocking'`
- `output.filename` 固定单入口（如 `main.js`）
- `optimization.splitChunks: false`（及避免 runtime 独立 chunk）
- `output.iife: true`；不启用 `output.module`
- CSS 抽出为独立文件
- `devServer`: `port: 5174`、端口占用即失败、CORS 响应头、开启 hot
- 生产 `minimize: false`（与现配置一致，便于联调排查）

### `apps/subapp-basic/package.json`

```json
{
  "scripts": {
    "dev": "rspack serve",
    "build": "tsc --noEmit && rspack build",
    "preview": "rspack preview",
    "check": "vp check"
  }
}
```

- 新增依赖：`@rspack/core`、`@rspack/cli`、`@rspack/dev-server`（`serve` / `preview` 的 peer）；TypeScript 由 Rspack 内置能力处理，不另加 loader，除非验证失败
- 保留 `vite` / `vite-plus` 作为 `check` / Vitest 工具链依赖（与仓库其余包一致）
- 删除 `vite.config.ts`；不再把 Vite 用于子应用打包或开发服务

### 根 `package.json`

将：

```text
vp run micro-frontend#build && vp run subapp-basic#build && vp run -F ./apps/* --parallel dev
```

改为：

```text
vp run micro-frontend#build && vp run -F ./apps/* --parallel dev
```

## 测试

将 `tests/vite-config.test.ts` 替换为 `tests/rspack-config.test.ts`，断言：

1. 根 `dev` 脚本不再包含 `subapp-basic#build`
2. 子应用 scripts 分别为 `rspack serve` / `rspack build` / `rspack preview`
3. `devServer` 固定 `5174` 并允许跨域
4. 构建输出为未压缩、单文件、经典 IIFE（非 module）

## 文档

更新根 `README.md` 与 `packages/micro-frontend/README.md` 中「子应用由 Vite+ 构建为 IIFE」的表述，改为 Rspack；端口、Hash 路由与联调步骤保持不变。

## 验收标准

1. `vp run subapp-basic#build` 生成的 HTML 使用普通 `<script src>`，无 `type="module"`
2. `vp check`、相关测试与构建通过（优先完整 `vp run ready`）
3. `vp run dev` 后主应用 `5173`、子应用 `5174` 可访问；`#/app/basic` 可挂载并完成数据/事件通信

## 非目标

- 不迁移 `host-basic` 或 `packages/micro-frontend` 到 Rspack
- 不在本迭代为运行时增加原生 ESM 子应用支持
- 不引入 Rsbuild 封装层
- 不改变 `micro-app` 生命周期协议与共享数据/事件 API
