import { useData } from "vitepress";
import { defineComponent, h, onMounted, ref, watch } from "vue";

let diagramCounter = 0;

export default defineComponent({
  name: "MermaidDiagram",
  props: {
    code: {
      type: String,
      required: true,
    },
  },
  setup(props) {
    const { isDark } = useData();
    const svg = ref("");
    const errorMessage = ref("");

    const renderDiagram = async () => {
      if (typeof window === "undefined") return;

      const source = decodeURIComponent(props.code);
      errorMessage.value = "";

      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "loose",
          theme: isDark.value ? "dark" : "default",
        });
        const id = `vp-mermaid-${++diagramCounter}`;
        const result = await mermaid.render(id, source);
        svg.value = result.svg;
      } catch (error) {
        svg.value = "";
        errorMessage.value = error instanceof Error ? error.message : String(error);
      }
    };

    onMounted(() => {
      void renderDiagram();
    });

    watch([isDark, () => props.code], () => {
      void renderDiagram();
    });

    return () => {
      if (errorMessage.value) {
        return h("div", { class: "vp-mermaid vp-mermaid-error" }, [
          h("p", `Mermaid 渲染失败：${errorMessage.value}`),
          h("pre", decodeURIComponent(props.code)),
        ]);
      }

      if (!svg.value) {
        return h("div", { class: "vp-mermaid vp-mermaid-loading" }, "正在渲染架构图…");
      }

      return h("div", {
        class: "vp-mermaid",
        innerHTML: svg.value,
      });
    };
  },
});
