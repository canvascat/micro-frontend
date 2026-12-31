import { createHtmlTemplate } from "../sandbox/shared/document";
import { nativeLocation } from "../sandbox/global";
import { appHtmlTagName, appHeadTagName, appBodyTagName } from "../sandbox/constant";
import { resolveCssRelativePath } from "../sandbox/shared/document";
import { fetchText } from "./fetch-text";

export type Asset = {
  code: string;
  url?: string;
  attributes?: NamedNodeMap;
};

const wrapElement = (str: string, tag = "div") => {
  const node = document.createElement(tag);
  node.innerHTML = str;
  return node;
};

const isStylesheetLink = (link: HTMLLinkElement): boolean =>
  link.getAttribute("rel")?.trim().toLowerCase() === "stylesheet" &&
  Boolean(link.getAttribute("href"));

const loadStyleAssets = async (
  nodes: Array<HTMLStyleElement | HTMLLinkElement>,
  baseUrl: string,
): Promise<{ styles: Asset[]; links: Asset[]; styleAssets: Asset[] }> => {
  const locationHref = nativeLocation.href;
  const tasks: Array<Promise<{ kind: "style" | "link"; asset: Asset } | null>> = nodes.map(
    (node) => {
      if (node.tagName === "STYLE") {
        const style = node as HTMLStyleElement;
        const cssText = style.textContent ?? style.innerText ?? "";
        return Promise.resolve({
          kind: "style" as const,
          asset: {
            code: resolveCssRelativePath(cssText, baseUrl, locationHref),
            attributes: style.attributes,
          },
        });
      }

      const link = node as HTMLLinkElement;
      if (!isStylesheetLink(link)) {
        return Promise.resolve(null);
      }

      const href = new URL(link.getAttribute("href")!, baseUrl).href;
      return fetchText(href, "样式表").then((code) => ({
        kind: "link" as const,
        asset: {
          code: resolveCssRelativePath(code, href, locationHref),
          url: href,
        },
      }));
    },
  );

  const settled = await Promise.all(tasks);
  const styles: Asset[] = [];
  const links: Asset[] = [];
  const styleAssets: Asset[] = [];

  for (const item of settled) {
    if (!item) continue;
    styleAssets.push(item.asset);
    if (item.kind === "style") {
      styles.push(item.asset);
    } else {
      links.push(item.asset);
    }
  }

  return { styles, links, styleAssets };
};

const loadScripts = (scripts: HTMLScriptElement[], baseUrl: string): Promise<Asset[]> => {
  return Promise.all(
    scripts.map((script) => {
      if (!script.getAttribute("src")) {
        return Promise.resolve({
          code: script.textContent || "",
        });
      }

      const src = new URL(script.getAttribute("src")!, baseUrl).href;
      return fetchText(src, "脚本").then((code) => ({
        code,
        url: src,
      }));
    }),
  );
};

const createAppRoot = (root: HTMLElement) => {
  const appRoot = createHtmlTemplate({
    html: appHtmlTagName,
    head: appHeadTagName,
    body: appBodyTagName,
  });
  const appBody = appRoot.querySelector(appBodyTagName);
  const body = root.querySelector("body");
  if (!body || !appBody) {
    throw new Error("HTML body is not exist");
  }
  body.childNodes.forEach((node) => {
    if (node.nodeName !== "SCRIPT") {
      appBody.appendChild(node.cloneNode(true));
    }
  });
  return appRoot;
};

const fetchHtml = (url: string) => {
  return fetchText(url, "HTML", { cache: "no-store" });
};

export const loadHtml = async (url: string) => {
  // GitHub Pages 等场景常传入站点相对路径（如 /micro-frontend/subapp/）。
  // URL 构造函数要求 base 必须是绝对 URL，否则会抛 Invalid base URL。
  const absoluteUrl = new URL(url, nativeLocation.href).href;

  return fetchHtml(absoluteUrl).then((htmlStr) => {
    if (!htmlStr) {
      throw new Error(`HTML is empty: ${absoluteUrl}`);
    }

    const root = wrapElement(htmlStr, "html");
    const styleNodes = Array.from(
      root.querySelectorAll<HTMLStyleElement | HTMLLinkElement>("style, link"),
    );
    const scripts = Array.from(root.querySelectorAll<HTMLScriptElement>("script"));

    return Promise.all([
      loadStyleAssets(styleNodes, absoluteUrl),
      loadScripts(scripts, absoluteUrl),
    ]).then(([{ styles, links, styleAssets }, loadedScripts]) => {
      return {
        appRoot: createAppRoot(root),
        styles,
        links,
        styleAssets,
        scripts: loadedScripts,
      };
    });
  });
};
