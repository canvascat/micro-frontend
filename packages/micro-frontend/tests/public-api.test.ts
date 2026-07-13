// @vitest-environment happy-dom

import { expect, test } from "vite-plus/test";
import * as runtime from "../src/index.ts";

test("只暴露批准的公共 API", () => {
  expect(Object.keys(runtime).sort()).toEqual([
    "MicroFrontend",
    "defineMicroAppLifecycle",
    "getGlobalData",
    "publishEvent",
    "setGlobalData",
    "subscribeEvent",
  ]);
  expect("Sandbox" in runtime).toBe(false);
});
