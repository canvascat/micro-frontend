import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    {
      name: "classic-iife-entry",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(html) {
          return html.replace(
            '<script type="module" crossorigin src="/assets/micro-app.js"></script>',
            '<script src="/assets/micro-app.js"></script>',
          );
        },
      },
    },
  ],
  server: { port: 5174, strictPort: true, cors: true },
  build: {
    target: "es2018",
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "assets/micro-app.js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
});
