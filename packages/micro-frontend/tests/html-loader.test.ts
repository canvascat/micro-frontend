// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from "vite-plus/test";
import { loadHtml } from "../src/loader/html-loader.ts";

afterEach(() => vi.unstubAllGlobals());

test("解析内联资源并按子应用地址解析相对资源", async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://child.test/app/index.html") {
      return new Response(`
        <html><head>
          <style>.hero{background:url('./inline.png')}</style>
          <link rel="stylesheet" href="./assets/app.css">
        </head><body><main id="child"></main><script src="./assets/app.js"></script></body></html>
      `);
    }
    if (url === "https://child.test/app/assets/app.css") {
      return new Response(".logo{background:url('../logo.svg')}");
    }
    if (url === "https://child.test/app/assets/app.js") {
      return new Response("window.loaded = true;");
    }
    return new Response("不存在", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);

  const result = await loadHtml("https://child.test/app/index.html");
  expect(result.styles[0].code).toContain("https://child.test/app/inline.png");
  expect(result.links[0].code).toContain("https://child.test/app/logo.svg");
  expect(result.scripts[0].url).toBe("https://child.test/app/assets/app.js");
  expect(result.appRoot.querySelector("#child")).not.toBeNull();
});

test("HTML 请求失败时报告状态码和 URL", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("不存在", { status: 404 })),
  );

  await expect(loadHtml("https://child.test/missing/index.html")).rejects.toThrow(
    "HTML 加载失败 (404): https://child.test/missing/index.html",
  );
});
