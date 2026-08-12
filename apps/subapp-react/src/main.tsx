import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { defineMicroAppLifecycle, publishEvent } from "micro-frontend";
import { App } from "./App";
import { BrowserHistorySync } from "./BrowserHistorySync";
import { toMemoryLocation } from "./routing";
import "./styles/app.css";

let root: Root | undefined;

async function mount(): Promise<void> {
  const el = document.querySelector("#subapp-root");
  if (!el) throw new Error("子应用挂载点不存在: #subapp-root");
  root?.unmount();
  root = createRoot(el);
  root.render(
    <StrictMode>
      <MemoryRouter initialEntries={[toMemoryLocation(window.location)]} initialIndex={0}>
        <BrowserHistorySync />
        <App />
      </MemoryRouter>
    </StrictMode>,
  );
  publishEvent("demo.lifecycle", { state: "mounted" });
}

async function unmount(): Promise<void> {
  root?.unmount();
  root = undefined;
  document.querySelector("#subapp-root")?.replaceChildren();
  publishEvent("demo.lifecycle", { state: "unmounted" });
}

defineMicroAppLifecycle({ mount, unmount });
