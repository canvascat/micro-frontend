import { createIcons, Minus, Plus, Send } from "lucide";
import { getGlobalData, publishEvent, subscribeEvent } from "micro-frontend";
import "./style.css";

type Profile = { name: string; role: string };
type Message = { text: string; sentAt: string };

let count = 0;
let unsubscribeHostMessage: (() => void) | undefined;
const disposers: Array<() => void> = [];

function escapeHtml(value: string): string {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}

function listen(selector: string, handler: () => void): void {
  const element = document.querySelector<HTMLButtonElement>(selector);
  if (!element) throw new Error(`子应用操作控件不存在: ${selector}`);
  element.addEventListener("click", handler);
  disposers.push(() => element.removeEventListener("click", handler));
}

function updateCounter(): void {
  const output = document.querySelector<HTMLOutputElement>("#counter-value");
  if (output) output.value = String(count);
}

function render(): void {
  const root = document.querySelector<HTMLElement>("#subapp-root");
  if (!root) throw new Error("子应用挂载点不存在: #subapp-root");
  const profile = getGlobalData<Profile>("demo.profile");
  root.innerHTML = `
    <section class="subapp-shell" aria-labelledby="subapp-title">
      <header class="subapp-header">
        <div>
          <p class="eyebrow">SUBAPP BASIC</p>
          <h2 id="subapp-title">账户工作台</h2>
        </div>
        <span class="status"><span aria-hidden="true"></span>已挂载</span>
      </header>
      <dl class="profile-grid">
        <div><dt>姓名</dt><dd>${escapeHtml(profile?.name ?? "未设置")}</dd></div>
        <div><dt>角色</dt><dd>${escapeHtml(profile?.role ?? "未设置")}</dd></div>
      </dl>
      <section class="message-panel" aria-labelledby="message-title">
        <h3 id="message-title">主应用消息</h3>
        <output id="host-message">尚未收到消息</output>
      </section>
      <footer class="subapp-actions">
        <div class="counter" aria-label="本地计数器">
          <button id="decrement" class="icon-button" type="button" aria-label="减少计数">
            <i data-lucide="minus"></i>
          </button>
          <output id="counter-value">${count}</output>
          <button id="increment" class="icon-button" type="button" aria-label="增加计数">
            <i data-lucide="plus"></i>
          </button>
        </div>
        <button id="notify-host" class="primary-button" type="button">
          <i data-lucide="send"></i><span>通知主应用</span>
        </button>
      </footer>
    </section>
  `;
  createIcons({ icons: { Minus, Plus, Send }, attrs: { "aria-hidden": "true" } });
  listen("#decrement", () => {
    count -= 1;
    updateCounter();
  });
  listen("#increment", () => {
    count += 1;
    updateCounter();
  });
  listen("#notify-host", () => {
    publishEvent<Message>("demo.child-message", {
      text: `子应用当前计数为 ${count}`,
      sentAt: new Date().toISOString(),
    });
  });
}

export async function mount(): Promise<void> {
  unsubscribeHostMessage?.();
  disposers.splice(0).forEach((dispose) => dispose());
  render();
  unsubscribeHostMessage = subscribeEvent<Message>("demo.host-message", (message) => {
    const output = document.querySelector("#host-message");
    if (output) output.textContent = message?.text ?? "";
  });
  publishEvent("demo.lifecycle", { state: "mounted" });
}

export async function unmount(): Promise<void> {
  unsubscribeHostMessage?.();
  unsubscribeHostMessage = undefined;
  disposers.splice(0).forEach((dispose) => dispose());
  document.querySelector("#subapp-root")?.replaceChildren();
  publishEvent("demo.lifecycle", { state: "unmounted" });
}

(window as Window & { "micro-app"?: { mount: typeof mount; unmount: typeof unmount } })[
  "micro-app"
] = { mount, unmount };
