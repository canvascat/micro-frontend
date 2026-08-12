import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toBrowserUrl, toMemoryLocation, underAppBasename } from "./routing";

/**
 * MemoryRouter 不监听浏览器 history，由本组件单向同步：
 * - 子应用内导航 → pushState（地址栏仍是 /app/react/...）
 * - 浏览器前进后退且仍在 basename 内 → 更新 MemoryRouter
 * - 主应用离开 basename → 忽略，避免 replaceState 抢回 URL
 */
export function BrowserHistorySync() {
  const location = useLocation();
  const navigate = useNavigate();
  const syncingFromBrowser = useRef(false);

  useEffect(() => {
    if (syncingFromBrowser.current) return;
    const next = toBrowserUrl(location);
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) {
      window.history.pushState(null, "", next);
    }
  }, [location]);

  useEffect(() => {
    const onPopState = () => {
      if (!underAppBasename(window.location.pathname)) return;
      syncingFromBrowser.current = true;
      navigate(toMemoryLocation(window.location), { replace: true });
      queueMicrotask(() => {
        syncingFromBrowser.current = false;
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [navigate]);

  return null;
}
