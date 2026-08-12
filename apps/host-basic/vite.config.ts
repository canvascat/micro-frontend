import { defineConfig } from "vite-plus";

const pagesBase = process.env.PAGES_BASE;
const base = pagesBase ? (pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`) : "/";
const root = base.replace(/\/$/, "");

export default defineConfig({
  base,
  server: {
    port: 5173,
    strictPort: true,
    proxy:
      base === "/"
        ? undefined
        : {
            [`${root}/subapp`]: {
              target: "http://127.0.0.1:5174",
              changeOrigin: true,
            },
            [`${root}/subapp-react`]: {
              target: "http://127.0.0.1:5175",
              changeOrigin: true,
            },
            [`${root}/subapp-vue`]: {
              target: "http://127.0.0.1:5176",
              changeOrigin: true,
            },
          },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
