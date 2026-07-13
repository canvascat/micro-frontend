import { defineConfig } from "vite-plus";

export default defineConfig({
  server: { port: 5174, strictPort: true, cors: true },
  preview: { port: 5174, strictPort: true, cors: true },
  build: {
    minify: false,
    rolldownOptions: {
      output: {
        format: "iife",
      },
    },
  },
});
