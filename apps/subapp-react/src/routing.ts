/** 子应用挂载 basename，不含尾斜杠；Pages 下形如 /micro-frontend/app/react */
export const appBasename = (__APP_BASENAME__ || "/").replace(/\/+$/, "") || "";

export function underAppBasename(pathname: string): boolean {
  if (!appBasename) return true;
  return pathname === appBasename || pathname.startsWith(`${appBasename}/`);
}

/** 浏览器 pathname → MemoryRouter 路径（含 search/hash） */
export function toMemoryLocation(url: { pathname: string; search: string; hash: string }): string {
  let { pathname } = url;
  if (appBasename && underAppBasename(pathname)) {
    pathname = pathname.slice(appBasename.length) || "/";
  }
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  return `${pathname}${url.search}${url.hash}`;
}

/** MemoryRouter location → 浏览器完整路径 */
export function toBrowserUrl(location: { pathname: string; search: string; hash: string }): string {
  const path =
    location.pathname === "/" ? appBasename || "/" : `${appBasename}${location.pathname}`;
  return `${path}${location.search}${location.hash}`;
}
