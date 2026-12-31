// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from "vite-plus/test";
import { loadHtml } from "../src/loader/html-loader.ts";

afterEach(() => vi.unstubAllGlobals());

const getRequestUrl = (input: RequestInfo | URL) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

test("解析内联资源并按子应用地址解析相对资源", async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = getRequestUrl(input);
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
  expect(fetchMock).toHaveBeenCalledWith("https://child.test/app/index.html", {
    cache: "no-store",
  });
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

test("样式表请求失败时报告资源种类、状态码和 URL", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = getRequestUrl(input);
      if (url === "https://child.test/app/index.html") {
        return new Response(
          '<html><head><link rel="stylesheet" href="./assets/app.css"></head><body></body></html>',
        );
      }
      return new Response("不存在", { status: 404 });
    }),
  );

  await expect(loadHtml("https://child.test/app/index.html")).rejects.toThrow(
    "样式表 加载失败 (404): https://child.test/app/assets/app.css",
  );
});

test("脚本请求失败时报告资源种类、状态码和 URL", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = getRequestUrl(input);
      if (url === "https://child.test/app/index.html") {
        return new Response(
          '<html><head></head><body><script src="./assets/app.js"></script></body></html>',
        );
      }
      return new Response("服务异常", { status: 500 });
    }),
  );

  await expect(loadHtml("https://child.test/app/index.html")).rejects.toThrow(
    "脚本 加载失败 (500): https://child.test/app/assets/app.js",
  );
});

test("网络异常时保留原始错误作为 cause", async () => {
  const networkError = new TypeError("network unavailable");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw networkError;
    }),
  );

  let rejection: unknown;
  try {
    await loadHtml("https://child.test/app/index.html");
  } catch (error) {
    rejection = error;
  }

  expect(rejection).toBeInstanceOf(Error);
  expect(rejection).toMatchObject({
    message: "HTML 加载失败: https://child.test/app/index.html",
  });
  expect((rejection as Error).cause).toBe(networkError);
});

test("相对路径入口会相对当前页面解析，避免 Invalid base URL", async () => {
  const entryUrl = new URL("/micro-frontend/subapp/", window.location.href).href;
  const cssUrl = new URL("/micro-frontend/subapp/main.css", window.location.href).href;
  const jsUrl = new URL("/micro-frontend/subapp/main.js", window.location.href).href;

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = getRequestUrl(input);
    if (url === entryUrl) {
      return new Response(`
        <html><head>
          <link rel="stylesheet" href="/micro-frontend/subapp/main.css">
        </head><body><main id="child"></main>
        <script src="/micro-frontend/subapp/main.js"></script></body></html>
      `);
    }
    if (url === cssUrl) {
      return new Response(".ok{}");
    }
    if (url === jsUrl) {
      return new Response("window.loaded = true;");
    }
    return new Response("不存在", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);

  const result = await loadHtml("/micro-frontend/subapp/");
  expect(fetchMock).toHaveBeenCalledWith(entryUrl, {
    cache: "no-store",
  });
  expect(result.links[0].url).toBe(cssUrl);
  expect(result.scripts[0].url).toBe(jsUrl);
});

test("忽略 icon、preload、manifest 等非 stylesheet 的 link 标签", async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = getRequestUrl(input);
    if (url === "https://child.test/app/index.html") {
      return new Response(`
        <html><head>
          <link rel="icon" href="./favicon.ico">
          <link rel="preload" as="script" href="./prefetch.js">
          <link rel="manifest" href="./manifest.json">
          <link rel="stylesheet" href="./app.css">
        </head><body></body></html>
      `);
    }
    if (url === "https://child.test/app/app.css") {
      return new Response(".ok{}");
    }
    return new Response("不应请求非样式表", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);

  const result = await loadHtml("https://child.test/app/index.html");
  const requestedUrls = fetchMock.mock.calls.map(([input]) => getRequestUrl(input));
  expect(requestedUrls).toEqual([
    "https://child.test/app/index.html",
    "https://child.test/app/app.css",
  ]);
  expect(result.links).toHaveLength(1);
  expect(result.links[0].url).toBe("https://child.test/app/app.css");
  expect(result.styleAssets).toHaveLength(1);
});

test("混合内联 style 与外链 stylesheet 时 styleAssets 保持 HTML 原始顺序", async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = getRequestUrl(input);
    if (url === "https://child.test/app/index.html") {
      return new Response(`
        <html><head>
          <style>.first{color:red}</style>
          <link rel="stylesheet" href="./second.css">
          <style>.third{color:blue}</style>
          <link rel="STYLESHEET" href="./fourth.css">
        </head><body></body></html>
      `);
    }
    if (url === "https://child.test/app/second.css") {
      return new Response(".second{color:green}");
    }
    if (url === "https://child.test/app/fourth.css") {
      return new Response(".fourth{color:black}");
    }
    return new Response("不存在", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);

  const result = await loadHtml("https://child.test/app/index.html");
  expect(result.styleAssets.map((asset) => asset.code.trim())).toEqual([
    ".first{color:red}",
    ".second{color:green}",
    ".third{color:blue}",
    ".fourth{color:black}",
  ]);
  expect(result.styles).toHaveLength(2);
  expect(result.links).toHaveLength(2);
});
