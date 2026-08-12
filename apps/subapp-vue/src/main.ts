import { createApp, type App as VueApp } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { defineMicroAppLifecycle, publishEvent } from "micro-frontend";
import App from "./App.vue";
import HomeView from "./views/HomeView.vue";
import AboutView from "./views/AboutView.vue";
import { toBrowserUrl, toMemoryLocation, underAppBasename } from "./routing";
import "./styles/app.css";

let app: VueApp | undefined;
let router: Router | undefined;
let stopAfterEach: (() => void) | undefined;
let onPopState: (() => void) | undefined;

function createSubappRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: HomeView },
      { path: "/about", name: "about", component: AboutView },
    ],
  });
}

/**
 * MemoryHistory 不抢浏览器 history；仅在 basename 内同步地址栏，
 * 主应用离开时忽略 popstate，避免 Vue Router replaceState 回占 URL。
 */
function bindBrowserHistory(nextRouter: Router): void {
  stopAfterEach = nextRouter.afterEach((to) => {
    const next = toBrowserUrl(to.fullPath);
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) {
      window.history.pushState(null, "", next);
    }
  });

  onPopState = () => {
    if (!underAppBasename(window.location.pathname)) return;
    void nextRouter.replace(toMemoryLocation(window.location));
  };
  window.addEventListener("popstate", onPopState);
}

function unbindBrowserHistory(): void {
  stopAfterEach?.();
  stopAfterEach = undefined;
  if (onPopState) {
    window.removeEventListener("popstate", onPopState);
    onPopState = undefined;
  }
}

async function mount(): Promise<void> {
  const el = document.querySelector("#subapp-root");
  if (!el) throw new Error("子应用挂载点不存在: #subapp-root");
  unbindBrowserHistory();
  app?.unmount();
  el.replaceChildren();
  const mountPoint = document.createElement("div");
  el.append(mountPoint);
  router = createSubappRouter();
  await router.replace(toMemoryLocation(window.location));
  bindBrowserHistory(router);
  app = createApp(App);
  app.use(router);
  app.mount(mountPoint);
  await router.isReady();
  publishEvent("demo.lifecycle", { state: "mounted" });
}

async function unmount(): Promise<void> {
  unbindBrowserHistory();
  app?.unmount();
  app = undefined;
  router = undefined;
  document.querySelector("#subapp-root")?.replaceChildren();
  publishEvent("demo.lifecycle", { state: "unmounted" });
}

defineMicroAppLifecycle({ mount, unmount });
