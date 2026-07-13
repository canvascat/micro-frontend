import { readFile } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import subappConfig from "../vite.config.ts";

async function readPackageJson(path: URL): Promise<{ scripts: Record<string, string> }> {
  return JSON.parse(await readFile(path, "utf8")) as { scripts: Record<string, string> };
}

test("根 dev 在启动应用前依次构建运行时和子应用", async () => {
  const rootPackage = await readPackageJson(new URL("../../../package.json", import.meta.url));

  expect(rootPackage.scripts.dev).toBe(
    "vp run micro-frontend#build && vp run subapp-basic#build && vp run -F ./apps/* --parallel dev",
  );
});

test("子应用 dev 使用开发服务，preview 使用预览服务", async () => {
  const subappPackage = await readPackageJson(new URL("../package.json", import.meta.url));

  expect(subappPackage.scripts.dev).toBe("vp dev");
  expect(subappPackage.scripts.preview).toBe("vp preview");
});

test("子应用开发和预览服务固定 5174 并允许跨域加载", () => {
  expect(subappConfig.server).toEqual({ port: 5174, strictPort: true, cors: true });
  expect(subappConfig.preview).toEqual({ port: 5174, strictPort: true, cors: true });
});

test("子应用构建为未压缩的 IIFE 产物", () => {
  expect(subappConfig.build).toMatchObject({
    minify: false,
    rolldownOptions: {
      output: {
        format: "iife",
      },
    },
  });
});
