import { useData } from "vitepress";
import {
  type Component,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  Teleport,
  watch,
} from "vue";

let diagramCounter = 0;

const MIN_INLINE_SCALE = 0.5;
const MAX_INLINE_SCALE = 2.5;
const MIN_MODAL_SCALE = 0.25;
const MAX_MODAL_SCALE = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(value.toFixed(2))));
}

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

    const inlineScale = ref(1);
    const isModalOpen = ref(false);
    const modalScale = ref(1);
    const panX = ref(0);
    const panY = ref(0);
    const isDragging = ref(false);
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOriginX = 0;
    let dragOriginY = 0;

    const renderDiagram = async () => {
      if (typeof window === "undefined") return;

      const source = decodeURIComponent(props.code);
      errorMessage.value = "";

      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: isDark.value ? "dark" : "default",
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
          themeVariables: {
            fontSize: "14px",
          },
          flowchart: {
            htmlLabels: true,
            padding: 16,
            nodeSpacing: 44,
            rankSpacing: 52,
            wrappingWidth: 260,
          },
        });
        const id = `vp-mermaid-${++diagramCounter}`;
        const result = await mermaid.render(id, source);
        svg.value = result.svg;
      } catch (error) {
        svg.value = "";
        errorMessage.value = error instanceof Error ? error.message : String(error);
      }
    };

    const resetModalView = () => {
      modalScale.value = 1;
      panX.value = 0;
      panY.value = 0;
    };

    const openModal = () => {
      if (!svg.value) return;
      resetModalView();
      isModalOpen.value = true;
    };

    const closeModal = () => {
      isModalOpen.value = false;
      isDragging.value = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isModalOpen.value) {
        closeModal();
      }
    };

    watch(isModalOpen, (open) => {
      if (typeof window === "undefined") return;
      if (open) {
        window.addEventListener("keydown", onKeyDown);
      } else {
        window.removeEventListener("keydown", onKeyDown);
      }
    });

    onMounted(() => {
      void renderDiagram();
    });

    onBeforeUnmount(() => {
      if (typeof window !== "undefined") {
        window.removeEventListener("keydown", onKeyDown);
      }
    });

    watch([isDark, () => props.code], () => {
      void renderDiagram();
    });

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.15 : -0.15;
      modalScale.value = clamp(modalScale.value + delta, MIN_MODAL_SCALE, MAX_MODAL_SCALE);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.currentTarget as HTMLElement | null;
      target?.setPointerCapture?.(event.pointerId);
      isDragging.value = true;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragOriginX = panX.value;
      dragOriginY = panY.value;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!isDragging.value) return;
      panX.value = dragOriginX + (event.clientX - dragStartX);
      panY.value = dragOriginY + (event.clientY - dragStartY);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!isDragging.value) return;
      const target = event.currentTarget as HTMLElement | null;
      target?.releasePointerCapture?.(event.pointerId);
      isDragging.value = false;
    };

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

      const inlinePct = Math.round(inlineScale.value * 100);
      const modalPct = Math.round(modalScale.value * 100);

      const inlineCard = h("div", { class: "vp-mermaid-card" }, [
        h("div", { class: "vp-mermaid-toolbar", role: "toolbar", "aria-label": "图表缩放工具栏" }, [
          h(
            "button",
            {
              type: "button",
              class: "vp-mermaid-btn",
              title: "缩小",
              "aria-label": "缩小",
              onClick: () => {
                inlineScale.value = clamp(
                  inlineScale.value - 0.25,
                  MIN_INLINE_SCALE,
                  MAX_INLINE_SCALE,
                );
              },
            },
            "−",
          ),
          h(
            "button",
            {
              type: "button",
              class: "vp-mermaid-btn vp-mermaid-pct",
              title: "重置为 100%",
              "aria-label": "重置缩放",
              onClick: () => {
                inlineScale.value = 1;
              },
            },
            `${inlinePct}%`,
          ),
          h(
            "button",
            {
              type: "button",
              class: "vp-mermaid-btn",
              title: "放大",
              "aria-label": "放大",
              onClick: () => {
                inlineScale.value = clamp(
                  inlineScale.value + 0.25,
                  MIN_INLINE_SCALE,
                  MAX_INLINE_SCALE,
                );
              },
            },
            "+",
          ),
          h(
            "button",
            {
              type: "button",
              class: "vp-mermaid-btn vp-mermaid-expand",
              title: "全屏放大查看（支持滚轮缩放与拖拽）",
              onClick: openModal,
            },
            "放大查看",
          ),
        ]),
        h(
          "div",
          {
            class: "vp-mermaid-stage",
            onDblclick: openModal,
          },
          [
            h("div", {
              class: ["vp-mermaid", inlineScale.value !== 1 ? "vp-mermaid-scaled" : ""],
              style: inlineScale.value === 1 ? undefined : { width: `${inlinePct}%` },
              innerHTML: svg.value,
            }),
          ],
        ),
      ]);

      const modal = isModalOpen.value
        ? h(
            "div",
            {
              class: "vp-mermaid-modal",
              role: "dialog",
              "aria-modal": "true",
              "aria-label": "Mermaid 图表全屏查看器",
              onClick: (event: MouseEvent) => {
                if (event.target === event.currentTarget) {
                  closeModal();
                }
              },
            },
            [
              h("div", { class: "vp-mermaid-modal-bar" }, [
                h("span", { class: "vp-mermaid-modal-hint" }, "滚轮缩放 · 拖拽平移 · Esc 关闭"),
                h("div", { class: "vp-mermaid-modal-actions" }, [
                  h(
                    "button",
                    {
                      type: "button",
                      class: "vp-mermaid-btn",
                      title: "缩小",
                      "aria-label": "全屏缩小",
                      onClick: () => {
                        modalScale.value = clamp(
                          modalScale.value - 0.25,
                          MIN_MODAL_SCALE,
                          MAX_MODAL_SCALE,
                        );
                      },
                    },
                    "−",
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      class: "vp-mermaid-btn vp-mermaid-pct",
                      title: "重置为 100%",
                      onClick: resetModalView,
                    },
                    `${modalPct}%`,
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      class: "vp-mermaid-btn",
                      title: "放大",
                      "aria-label": "全屏放大",
                      onClick: () => {
                        modalScale.value = clamp(
                          modalScale.value + 0.25,
                          MIN_MODAL_SCALE,
                          MAX_MODAL_SCALE,
                        );
                      },
                    },
                    "+",
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      class: "vp-mermaid-btn",
                      onClick: resetModalView,
                    },
                    "重置视图",
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      class: "vp-mermaid-btn vp-mermaid-close",
                      onClick: closeModal,
                    },
                    "关闭",
                  ),
                ]),
              ]),
              h(
                "div",
                {
                  class: ["vp-mermaid-modal-canvas", isDragging.value ? "is-dragging" : ""],
                  onWheel,
                  onPointerdown: onPointerDown,
                  onPointermove: onPointerMove,
                  onPointerup: onPointerUp,
                  onPointercancel: onPointerUp,
                },
                [
                  h("div", {
                    class: "vp-mermaid-modal-content",
                    style: {
                      transform: `translate(${panX.value}px, ${panY.value}px) scale(${modalScale.value})`,
                    },
                    innerHTML: svg.value,
                  }),
                ],
              ),
            ],
          )
        : null;

      return h("div", { class: "vp-mermaid-root" }, [
        inlineCard,
        h(Teleport as unknown as Component, { to: "body" }, () => (modal ? [modal] : [])),
      ]);
    };
  },
});
