import { defineConfig } from "vitepress";

const pagesBase = process.env.PAGES_BASE
  ? process.env.PAGES_BASE.endsWith("/")
    ? process.env.PAGES_BASE
    : `${process.env.PAGES_BASE}/`
  : "";

const base = pagesBase ? `${pagesBase}docs/` : "/";

export default defineConfig({
  title: "微前端文档",
  description: "微前端运行时工作区指南、架构 Wiki、API 参考与实践笔记",
  base,
  lang: "zh-CN",
  cleanUrls: true,
  lastUpdated: true,
  outDir: "dist",
  srcDir: ".",
  ignoreDeadLinks: [/^https?:\/\/localhost/],
  markdown: {
    image: {
      lazyLoad: true,
    },
    config(md) {
      const defaultFence = md.renderer.rules.fence;
      md.renderer.rules.fence = (tokens, idx, options, env, self) => {
        const token = tokens[idx];
        if (token.info.trim().toLowerCase() === "mermaid") {
          return `<MermaidDiagram code="${encodeURIComponent(token.content)}" />`;
        }
        return defaultFence
          ? defaultFence(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options);
      };
    },
  },
  themeConfig: {
    nav: [
      { text: "指南", link: "/guide/getting-started" },
      { text: "架构 Wiki", link: "/wiki/" },
      { text: "API 参考", link: "/runtime/" },
      { text: "实践笔记", link: "/archive/" },
      {
        text: "验证台",
        link: pagesBase || "/",
        target: "_blank",
      },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "指南",
          items: [
            { text: "快速开始", link: "/guide/getting-started" },
            { text: "工作区说明", link: "/guide/workspace" },
            { text: "GitHub Pages 部署", link: "/guide/deploy" },
          ],
        },
      ],
      "/wiki/": [
        {
          text: "架构 Wiki",
          items: [
            { text: "架构总览", link: "/wiki/" },
            { text: "应用编排与生命周期", link: "/wiki/lifecycle" },
            { text: "HTML 加载与资源转译", link: "/wiki/loader-and-assets" },
            { text: "JS 沙箱与 Membrane 内核", link: "/wiki/sandbox-core" },
            { text: "DOM / Document 与 Window 补丁", link: "/wiki/patchers" },
            { text: "跨沙箱通信与原生 Realm", link: "/wiki/global-bridge" },
          ],
        },
      ],
      "/runtime/": [
        {
          text: "API 参考",
          items: [
            { text: "概览", link: "/runtime/" },
            { text: "注册与加载", link: "/runtime/host" },
            { text: "生命周期", link: "/runtime/lifecycle" },
            { text: "通信", link: "/runtime/communication" },
          ],
        },
      ],
      "/archive/": [
        {
          text: "实践笔记",
          items: [
            { text: "索引", link: "/archive/" },
            { text: "技术方案", link: "/archive/tech-solution" },
            { text: "说明文档", link: "/archive/overview" },
            { text: "实现原理", link: "/archive/implementation" },
            { text: "优势", link: "/archive/advantages" },
            { text: "方案二约束", link: "/archive/plan2-constraints" },
            { text: "内存排查", link: "/archive/memory-investigation" },
            { text: "内存问题", link: "/archive/memory-issues" },
            {
              text: "问题记录",
              items: [
                { text: "概览", link: "/archive/problems/" },
                { text: "App 嵌套代理报错", link: "/archive/problems/nested-proxy-error" },
                {
                  text: "UIEvent view 指向代理 window",
                  link: "/archive/problems/uievent-view-proxy",
                },
                {
                  text: "Chrome 57 MutationObserver",
                  link: "/archive/problems/mutation-observer-chrome57",
                },
                { text: "React compositionend", link: "/archive/problems/react-compositionend" },
                { text: "切换重复请求", link: "/archive/problems/duplicate-requests" },
                { text: "开发环境卡顿", link: "/archive/problems/dev-jank" },
                { text: "shadowDOM e.target", link: "/archive/problems/shadow-event-target" },
                { text: "Shadow DOM 拖拽库", link: "/archive/problems/shadow-dnd" },
                {
                  text: "scroll-into-view-if-needed",
                  link: "/archive/problems/scroll-into-view",
                },
                { text: "测试查不到 Shadow 内节点", link: "/archive/problems/test-shadow-query" },
                { text: "截屏 fixed 层级", link: "/archive/problems/screenshot-fixed-zindex" },
                { text: "背景图片地址错误", link: "/archive/problems/background-image-url" },
                { text: "require() 图片路径", link: "/archive/problems/require-image-path" },
                { text: "svg-sprite-loader", link: "/archive/problems/svg-sprite-loader" },
                { text: "sourcemap 失效", link: "/archive/problems/sourcemap" },
                { text: "多 widget 卡顿", link: "/archive/problems/multi-widget-jank" },
                { text: "widget 偶发白屏", link: "/archive/problems/widget-white-screen" },
              ],
            },
          ],
        },
      ],
    },
    socialLinks: [{ icon: "github", link: "https://github.com/canvascat/micro-frontend" }],
    outline: { label: "本页目录" },
    search: { provider: "local" },
  },
});
