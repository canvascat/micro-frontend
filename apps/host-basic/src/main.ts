import { BookOpen, Boxes, Database, Home, Save, Send, createIcons } from "lucide";
import { MicroFrontend, publishEvent, setGlobalData, subscribeEvent } from "micro-frontend";
import "./style.css";

type Profile = { name: string; role: string };
type Message = { text: string; sentAt: string };

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("主应用挂载点不存在: #app");

const base = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

function joinBase(path = ""): string {
  const cleaned = path.replace(/^\/+/, "");
  if (!cleaned) return base === "/" ? "/" : base;
  return `${base}${cleaned}`.replace(/\/{2,}/g, "/");
}

function matchPrefix(prefix: string) {
  return (location: Location) => {
    const pathname = location.pathname.replace(/\/+$/, "") || "/";
    const target = joinBase(prefix).replace(/\/+$/, "") || "/";
    return pathname === target || pathname.startsWith(`${target}/`);
  };
}

const docsUrl = import.meta.env.VITE_DOCS_URL ?? "http://localhost:5177/";

const routes = {
  home: joinBase(),
  basic: joinBase("app/basic"),
  react: joinBase("app/react"),
  vue: joinBase("app/vue"),
  docs: docsUrl,
} as const;

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand"><i data-lucide="boxes"></i><span>微前端运行时验证台</span></div>
      <div class="runtime-status"><span aria-hidden="true"></span><strong id="runtime-status">等待路由</strong></div>
    </header>
    <aside class="sidebar" aria-label="主导航">
      <a href="${routes.home}" data-route="home"><i data-lucide="home"></i><span>主应用首页</span></a>
      <a href="${routes.basic}" data-route="basic"><i data-lucide="boxes"></i><span>基础子应用</span></a>
      <a href="${routes.react}" data-route="react"><i data-lucide="boxes"></i><span>React 子应用</span></a>
      <a href="${routes.vue}" data-route="vue"><i data-lucide="boxes"></i><span>Vue 子应用</span></a>
      <a href="${routes.docs}" target="_blank" rel="noopener noreferrer"><i data-lucide="book-open"></i><span>文档</span></a>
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
  icons: { BookOpen, Boxes, Database, Home, Save, Send },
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
const subappBasicUrl = import.meta.env.VITE_SUBAPP_URL ?? "http://localhost:5174/";
const subappReactUrl = import.meta.env.VITE_SUBAPP_REACT_URL ?? "http://localhost:5175/";
const subappVueUrl = import.meta.env.VITE_SUBAPP_VUE_URL ?? "http://localhost:5176/";

const initialProfile: Profile = { name: "林川", role: "平台工程师" };
setGlobalData("demo.profile", initialProfile);

subscribeEvent<{ state: "mounted" | "unmounted" }>("demo.lifecycle", (event) => {
  setStatus(event?.state === "mounted" ? "已挂载" : "已卸载");
});

subscribeEvent<Message>("demo.child-message", (event) => {
  appendEvent("子应用", event?.text ?? "", event?.sentAt);
});

function registerChild(name: string, prefix: string, url: string): void {
  runtime.registerApp({
    name,
    route: matchPrefix(prefix),
    url,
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
}

registerChild("subapp-basic", "app/basic", subappBasicUrl);
registerChild("subapp-react", "app/react", subappReactUrl);
registerChild("subapp-vue", "app/vue", subappVueUrl);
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

function activeRouteKey(): string {
  if (matchPrefix("app/basic")(window.location)) return "basic";
  if (matchPrefix("app/react")(window.location)) return "react";
  if (matchPrefix("app/vue")(window.location)) return "vue";
  return "home";
}

function updateNavigation(): void {
  const active = activeRouteKey();
  document.querySelectorAll<HTMLAnchorElement>("[data-route]").forEach((link) => {
    if (link.dataset.route === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname || "/";
}

document.querySelector(".sidebar")?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest<HTMLAnchorElement>("a[data-route]");
  if (!link || link.origin !== window.location.origin) return;
  event.preventDefault();
  // 与 Pages base（如 /micro-frontend/）对齐：用 link 解析后的绝对路径，避免相对 base 偏差
  const nextPath = normalizePath(link.pathname);
  const currentPath = normalizePath(window.location.pathname);
  const next = `${nextPath}${link.search}${link.hash}`;
  const current = `${currentPath}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history.pushState(null, "", `${link.pathname}${link.search}${link.hash}`);
  }
  updateNavigation();
});

window.addEventListener("popstate", updateNavigation);
updateNavigation();
