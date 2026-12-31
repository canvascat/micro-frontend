import * as singleSpa from "single-spa";
import { MicroApp } from "./micro-app";
import type { MicroAppConfig } from "./micro-app";

export class MicroFrontend {
  private started = false;
  private container: string | HTMLElement;

  constructor(container: string | HTMLElement) {
    this.container = container;
  }

  registerApp(appConfig: MicroAppConfig) {
    const exist = singleSpa.getAppNames().includes(appConfig.name);

    if (!exist) {
      singleSpa.registerApplication({
        name: appConfig.name,
        app: () => this.loadApp(appConfig),
        activeWhen: appConfig.route,
      });
    }
  }

  unregisterApp(name: string) {
    const exist = singleSpa.getAppNames().includes(name);

    if (exist) {
      return singleSpa.unregisterApplication(name);
    }
  }

  start() {
    if (!this.started) {
      this.started = true;
      singleSpa.start();
    }
  }

  private async loadApp(appConfig: MicroAppConfig) {
    const microApp = new MicroApp(appConfig);

    appConfig.loading?.(true);
    try {
      await microApp.load();

      return {
        bootstrap: () => Promise.resolve(),
        mount: () => Promise.resolve(microApp.mount(this.getAppContainer())),
        unmount: () => Promise.resolve(microApp.unmount()),
        unload: () => Promise.resolve(microApp.unload()),
      };
    } catch (error) {
      appConfig.error?.(error);
      throw error;
    } finally {
      appConfig.loading?.(false);
    }
  }

  private getAppContainer() {
    if (typeof this.container !== "string") {
      return this.container;
    }

    const selector = this.container;
    const container = document.querySelector<HTMLElement>(selector);
    if (!container) {
      throw new Error(`未找到子应用容器: ${selector}`);
    }

    return container;
  }
}
