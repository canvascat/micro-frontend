import { defineConfig } from "vite-plus";

const pagesBase = process.env.PAGES_BASE;
const base = pagesBase ? (pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`) : "/";
const subappProxyPath = `${base.replace(/\/$/, "")}/subapp`;

export default defineConfig({
  base,
  server: {
    port: 5173,
    strictPort: true,
    // Pages 同款相对路径：子应用在 5174 上也挂在 /micro-frontend/subapp 下，代理时保留路径
    proxy:
      base === "/"
        ? undefined
        : {
            [subappProxyPath]: {
              target: "http://127.0.0.1:5174",
              changeOrigin: true,
            },
          },
  },
});
