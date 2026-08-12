import { defineConfig } from "vite-plus";

const pagesBase = process.env.PAGES_BASE;
const base = pagesBase ? (pagesBase.endsWith("/") ? pagesBase : `${pagesBase}/`) : "/";

export default defineConfig({
  base,
  server: { port: 5173, strictPort: true },
});
