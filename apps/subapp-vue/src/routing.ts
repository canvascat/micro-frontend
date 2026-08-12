/** 子应用挂载 basename，不含尾斜杠；Pages 下形如 /micro-frontend/app/vue */
export const appBasename = (__APP_BASENAME__ || "/").replace(/\/+$/, "") || "";

export function underAppBasename(pathname: string): boolean {
  if (!appBasename) return true;
  return pathname === appBasename || pathname.startsWith(`${appBasename}/`);
}

export function toMemoryLocation(url: { pathname: string; search: string; hash: string }): string {
  let { pathname } = url;
  if (appBasename && underAppBasename(pathname)) {
    pathname = pathname.slice(appBasename.length) || "/";
  }
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  return `${pathname}${url.search}${url.hash}`;
}

export function toBrowserUrl(fullPath: string): string {
  const normalized = fullPath.startsWith("/") ? fullPath : `/${fullPath}`;
  if (normalized === "/") return appBasename || "/";
  return `${appBasename}${normalized}`;
}
