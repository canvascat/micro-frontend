import { appBodyTagName, appHeadTagName } from "./sandbox/constant";
import { loadHtml, type Asset } from "./loader";
import { createSandboxContainer, nativeDocument, Sandbox } from "./sandbox";
import { moduleResolver as defaultModuleResolver, transpileAssets } from "./sandbox/shared";
import { nativeWindow } from "./sandbox";

export interface MicroAppLifecycle {
  mount: () => void | Promise<void>;
  unmount: () => void | Promise<void>;
}

export interface MicroAppConfig {
  name: string;
  route: string | ((location: Location) => boolean);
  url: string;
  loading?: (show: boolean) => void;
  error?: (error: unknown) => void;
}

const LIFE_CIRCLES_KEY = "micro-app";

export class MicroApp {
  private name: string;
  private url: string;

  private sandboxContainer!: ReturnType<typeof createSandboxContainer>;
  private shadowRootContainer: HTMLElement;

  constructor(appConfig: Pick<MicroAppConfig, "name" | "url">) {
    const { name, url } = appConfig;
    this.name = name;
    this.url = url;
    this.shadowRootContainer = this.createShadowRoot();
  }

  load = async () => {
    const assets = await loadHtml(this.url);
    const { styles, links, styleAssets, scripts, appRoot } = assets;

    if (!appRoot) {
      throw new Error("App is not found");
    }

    // 添加 style
    const head = appRoot.querySelector(appHeadTagName);
    const body = appRoot.querySelector(appBodyTagName);
    if (!head || !body) {
      throw new Error("App head or body tag is not exist");
    }

    (styleAssets ?? [...styles, ...links]).forEach((style: Asset) =>
      this.createStyle(head, style.code, style.attributes),
    );

    const shadowRoot = this.shadowRootContainer.shadowRoot as unknown as HTMLElement;
    shadowRoot.appendChild(appRoot);

    // 实例化沙箱
    const defaultNodeTransformer = (node: any, opts: any) => {
      return transpileAssets(node, this.url, { ...opts, moduleResolver: defaultModuleResolver });
    };
    this.sandboxContainer = createSandboxContainer(this.name, () => shadowRoot, {
      fetch: window.fetch,
      nodeTransformer: defaultNodeTransformer,
      globalContext: nativeWindow,
    });
    const sandbox = this.sandboxContainer.instance;
    this.patchSandbox(sandbox);
    await this.sandboxContainer.mount(shadowRoot);

    // 执行 js
    try {
      scripts.forEach((script) => {
        const scriptNode = document.createElement("script");
        const codeFactory = sandbox.makeEvaluateFactory(script.code, script.url);
        scriptNode.textContent = codeFactory;
        scriptNode.setAttribute("defer", "defer");
        if (script.url) {
          scriptNode.dataset.src = script.url;
        }
        nativeDocument.body.appendChild(scriptNode);
      });
    } catch (error) {
      await this.unload();
      throw error;
    }
  };

  async mount(container: HTMLElement): Promise<void> {
    container.appendChild(this.shadowRootContainer);
    const shadowRoot = this.shadowRootContainer.shadowRoot as unknown as HTMLElement;
    await this.sandboxContainer.mount(shadowRoot);
    await this.getLifeCycles().mount();
  }

  async unmount(): Promise<void> {
    try {
      await this.getLifeCycles().unmount();
    } finally {
      try {
        await this.sandboxContainer.unmount();
      } finally {
        this.shadowRootContainer.remove();
      }
    }
  }

  async unload(): Promise<void> {
    if (this.sandboxContainer) {
      try {
        await this.sandboxContainer.unload();
      } finally {
        this.shadowRootContainer.remove();
      }
      return;
    }

    this.shadowRootContainer.remove();
  }

  private patchSandbox(sandbox: Sandbox) {
    let hasSvgScript = false;
    sandbox.addIntrinsics({
      // fix: 修复 svg-sprite-loader 在沙箱中查找到 nativeDocument.body 的问题，svg 加载方式换成其他形式时可以移除该标识符。
      __SVG_SPRITE__: {
        get() {
          return hasSvgScript;
        },
        set(value) {
          hasSvgScript = value;
          return true;
        },
      },
    });
  }

  private createShadowRoot = () => {
    const root = document.createElement("shadow-root");
    root.attachShadow({ mode: "open" });
    return root;
  };

  private createStyle = (head: Element, styleCode: string, attributes?: NamedNodeMap) => {
    const styleNode = document.createElement("style");
    styleNode.setAttribute("type", "text/css");
    if (attributes) {
      for (const attribute of attributes as any) {
        styleNode.setAttribute(attribute.name, attribute.value);
      }
    }
    styleNode.textContent = styleCode;
    head.appendChild(styleNode);
  };

  private getLifeCycles = () => {
    const lifeCycles = (this.sandboxContainer.instance.globalThis as any)[LIFE_CIRCLES_KEY] as
      | Partial<MicroAppLifecycle>
      | undefined;

    if (!lifeCycles || !lifeCycles.mount || !lifeCycles.unmount) {
      console.error("子应用缺少 mount() 或 unmount() 生命周期");
    }

    // 降级处理，避免 single-spa 报错影响其他 app 的加载
    const noop = () => Promise.resolve();
    const { mount = noop, unmount = noop } = lifeCycles ?? {};
    return { mount, unmount };
  };
}

export function defineMicroAppLifecycle(options: MicroAppLifecycle) {
  Object.assign(globalThis, { [LIFE_CIRCLES_KEY]: options });
}
