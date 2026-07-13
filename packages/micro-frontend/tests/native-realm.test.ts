// @vitest-environment happy-dom

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { globalDataKey } from "../src/sandbox/constant.ts";

type CommonJsRequire = (specifier: string) => unknown;
type CommonJsModule = { exports: Record<string, unknown> };

const resolveSourcePath = (relativePath: string) => {
  const packagePath = resolve(process.cwd(), "src", relativePath);
  return existsSync(packagePath)
    ? packagePath
    : resolve(process.cwd(), "packages/micro-frontend/src", relativePath);
};

const executeCommonJsInSandbox = <T extends object>(
  sourcePath: string,
  sandboxGlobal: object,
  requireModule: CommonJsRequire = (specifier) => {
    throw new Error(`未提供模块: ${specifier}`);
  },
): T => {
  const source = readFileSync(sourcePath, "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: {
      module: ModuleKind.CommonJS,
      target: ScriptTarget.ES2023,
    },
  });
  const module: CommonJsModule = { exports: {} };
  const execute = Reflect.construct(Function, [
    "sandboxGlobal",
    "module",
    "exports",
    "require",
    `with (sandboxGlobal) {\n${outputText}\n}`,
  ]) as (
    sandboxGlobal: object,
    module: CommonJsModule,
    exports: Record<string, unknown>,
    requireModule: CommonJsRequire,
  ) => void;

  execute(sandboxGlobal, module, module.exports, requireModule);
  return module.exports as T;
};

test("全局数据桥在代理嵌套上下文中仍写入原生 window", () => {
  type EnvModule = {
    nativeDocument: Document;
    nativeLocation: Location;
    nativeWindow: Window;
  };
  type DataModule = {
    getGlobalData<T = unknown>(key: string): T | undefined;
    setGlobalData<T>(key: string, value: T): void;
  };
  type GlobalDataWindow = Window & { qt_global_data?: Record<string, unknown> };

  const nativeWindow = window as GlobalDataWindow;
  const sandboxTarget = Object.create(null) as Record<PropertyKey, unknown>;
  let sandboxGlobal: WindowProxy;
  sandboxGlobal = new Proxy(sandboxTarget, {
    has: (_target, property) =>
      property === "Function" || property === "globalThis" || property === "window",
    get: (_target, property) => {
      if (property === "globalThis" || property === "window") return sandboxGlobal;
      if (property === "Function") return Reflect.get(nativeWindow, "Function");
      return Reflect.get(nativeWindow, property, nativeWindow);
    },
    set: (target, property, value) => Reflect.set(target, property, value),
  }) as unknown as WindowProxy;

  delete nativeWindow.qt_global_data;
  try {
    const envModule = executeCommonJsInSandbox<EnvModule>(
      resolveSourcePath("sandbox/global/env.ts"),
      sandboxGlobal,
    );
    const dataModule = executeCommonJsInSandbox<DataModule>(
      resolveSourcePath("sandbox/global/data.ts"),
      sandboxGlobal,
      (specifier) => {
        if (specifier === "./env") return envModule;
        if (specifier === "../constant") return { globalDataKey };
        throw new Error(`未知模块: ${specifier}`);
      },
    );

    dataModule.setGlobalData("realm", "native");

    expect(envModule.nativeWindow).toBe(nativeWindow);
    expect(dataModule.getGlobalData<string>("realm")).toBe("native");
    const nativeGlobalData = Reflect.get(nativeWindow, globalDataKey) as
      | Record<string, unknown>
      | undefined;
    expect(nativeGlobalData?.realm).toBe("native");
    expect(Reflect.get(sandboxTarget, globalDataKey)).toBeUndefined();
  } finally {
    delete nativeWindow.qt_global_data;
  }
});
