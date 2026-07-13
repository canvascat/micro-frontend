import { Boxes, Database, Home, Save, Send, createIcons } from "lucide";
import { MicroFrontend, publishEvent, setGlobalData, subscribeEvent } from "micro-frontend";
import "./style.css";

type Profile = { name: string; role: string };
type Message = { text: string; sentAt: string };

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("主应用挂载点不存在: #app");

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand"><i data-lucide="boxes"></i><span>微前端运行时验证台</span></div>
      <div class="runtime-status"><span aria-hidden="true"></span><strong id="runtime-status">等待路由</strong></div>
    </header>
    <aside class="sidebar" aria-label="主导航">
      <a href="#/" data-route="home"><i data-lucide="home"></i><span>主应用首页</span></a>
      <a href="#/app/basic" data-route="subapp"><i data-lucide="boxes"></i><span>基础子应用</span></a>
    </aside>
    <main class="workspace">
      <section class="control-band" aria-labelledby="controls-title">
        <div class="section-heading"><p>HOST BASIC</p><h1 id="controls-title">运行控制</h1></div>
        <div class="control-grid">
          <form id="profile-form" class="control-group">
            <h2><i data-lucide="database"></i>共享资料</h2>
            <label>姓名<input id="profile-name" value="林川" autocomplete="name"></label>
            <label>角色<input id="profile-role" value="平台工程师"></label>
            <button class="secondary-button" type="submit"><i data-lucide="save"></i><span>保存资料</span></button>
          </form>
          <form id="message-form" class="control-group">
            <h2><i data-lucide="send"></i>主应用事件</h2>
            <label>消息<input id="host-message-input" value="主应用状态已更新"></label>
            <button class="primary-button" type="submit"><i data-lucide="send"></i><span>发送到子应用</span></button>
          </form>
        </div>
      </section>
      <section class="app-stage" aria-labelledby="stage-title">
        <header><div><p>CHILD RUNTIME</p><h2 id="stage-title">子应用舞台</h2></div><span id="child-status">未挂载</span></header>
        <div id="runtime-error" class="error-banner" role="alert" hidden></div>
        <div class="micro-app-container"></div>
      </section>
      <section class="event-band" aria-labelledby="events-title">
        <header><p>EVENT STREAM</p><h2 id="events-title">事件日志</h2></header>
        <ol id="event-log" aria-live="polite"></ol>
      </section>
    </main>
  </div>
`;

createIcons({
  icons: { Boxes, Database, Home, Save, Send },
  attrs: { "aria-hidden": "true" },
});

let hasRuntimeError = false;

function setStatus(value: string): void {
  const runtimeStatus = document.querySelector("#runtime-status");
  const childStatus = document.querySelector("#child-status");
  if (runtimeStatus) runtimeStatus.textContent = value;
  if (childStatus) childStatus.textContent = value;
}

function showError(message: string): void {
  hasRuntimeError = true;
  setStatus("加载失败");
  const banner = document.querySelector<HTMLElement>("#runtime-error");
  if (banner) {
    banner.hidden = false;
    banner.textContent = message;
  }
}

function clearError(): void {
  hasRuntimeError = false;
  const banner = document.querySelector<HTMLElement>("#runtime-error");
  if (banner) {
    banner.hidden = true;
    banner.textContent = "";
  }
}

function appendEvent(source: string, text: string, sentAt = new Date().toISOString()): void {
  const log = document.querySelector<HTMLOListElement>("#event-log");
  if (!log) return;
  const item = document.createElement("li");
  const title = document.createElement("strong");
  const content = document.createElement("span");
  const time = document.createElement("time");
  title.textContent = source;
  content.textContent = text;
  time.dateTime = sentAt;
  time.textContent = new Date(sentAt).toLocaleTimeString("zh-CN", { hour12: false });
  item.append(title, content, time);
  log.prepend(item);
  while (log.children.length > 20) log.lastElementChild?.remove();
}

const runtime = new MicroFrontend(".micro-app-container");
const subappUrl = import.meta.env.VITE_SUBAPP_URL ?? "http://localhost:5174/";

const initialProfile: Profile = { name: "林川", role: "平台工程师" };
setGlobalData("demo.profile", initialProfile);

subscribeEvent<{ state: "mounted" | "unmounted" }>("demo.lifecycle", (event) => {
  setStatus(event?.state === "mounted" ? "已挂载" : "已卸载");
});

subscribeEvent<Message>("demo.child-message", (event) => {
  appendEvent("子应用", event?.text ?? "", event?.sentAt);
});

runtime.registerApp({
  name: "subapp-basic",
  route: (location) => location.hash.startsWith("#/app/basic"),
  url: subappUrl,
  loading: (show) => {
    if (show) {
      clearError();
      setStatus("加载中");
    } else if (!hasRuntimeError) {
      setStatus("等待挂载");
    }
  },
  error: (error) => showError(error instanceof Error ? error.message : String(error)),
});
runtime.start();

document.querySelector<HTMLFormElement>("#profile-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector<HTMLInputElement>("#profile-name")?.value.trim() ?? "";
  const role = document.querySelector<HTMLInputElement>("#profile-role")?.value.trim() ?? "";
  const profile: Profile = { name, role };
  setGlobalData("demo.profile", profile);
  const message: Message = {
    text: `共享资料已更新：${name} / ${role}`,
    sentAt: new Date().toISOString(),
  };
  publishEvent("demo.host-message", message);
  appendEvent("主应用", message.text, message.sentAt);
});

document.querySelector<HTMLFormElement>("#message-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector<HTMLInputElement>("#host-message-input");
  const text = input?.value.trim() ?? "";
  if (!text) return;
  const message: Message = { text, sentAt: new Date().toISOString() };
  publishEvent("demo.host-message", message);
  appendEvent("主应用", text, message.sentAt);
});

function updateNavigation(): void {
  const childActive = window.location.hash.startsWith("#/app/basic");
  document.querySelectorAll<HTMLAnchorElement>("[data-route]").forEach((link) => {
    const active = link.dataset.route === (childActive ? "subapp" : "home");
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

window.addEventListener("hashchange", updateNavigation);
if (!window.location.hash) window.location.hash = "#/";
updateNavigation();
