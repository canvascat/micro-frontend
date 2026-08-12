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

const loadStyles = (styles: HTMLStyleElement[], baseUrl: string): Promise<Asset[]> => {
  const locationHref = nativeLocation.href;

  return Promise.resolve(
    styles.map((style) => ({
      code: resolveCssRelativePath(style.innerText, baseUrl, locationHref),
      attributes: style.attributes,
    })),
  );
};

const loadLinks = (links: HTMLLinkElement[], baseUrl: string): Promise<Asset[]> => {
  const locationHref = nativeLocation.href;

  return Promise.all(
    links
      .filter((link) => link.getAttribute("href"))
      .map((link) => {
        const href = new URL(link.getAttribute("href")!, baseUrl).href;
        return fetchText(href, "样式表").then((code) => ({
          code: resolveCssRelativePath(code, href, locationHref),
          url: href,
        }));
      }),
  );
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
    const styles = Array.from(root.querySelectorAll<HTMLStyleElement>("style"));
    const links = Array.from(root.querySelectorAll<HTMLLinkElement>("link"));
    const scripts = Array.from(root.querySelectorAll<HTMLScriptElement>("script"));

    return Promise.all([
      loadStyles(styles, absoluteUrl),
      loadLinks(links, absoluteUrl),
      loadScripts(scripts, absoluteUrl),
    ]).then((assets) => {
      const [styles, links, scripts] = assets;

      return {
        appRoot: createAppRoot(root),
        styles,
        links,
        scripts,
      };
    });
  });
};
