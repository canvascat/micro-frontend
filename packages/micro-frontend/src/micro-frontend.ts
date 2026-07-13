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
    return microApp.load().then(() => {
      appConfig.loading?.(false);

      const resolve = Promise.resolve();

      return {
        bootstrap: () => resolve,
        mount: () => {
          microApp.mount(this.getAppContainer());
          return resolve;
        },
        unmount: () => {
          microApp.unmount();
          return resolve;
        },
      };
    });
  }

  private getAppContainer() {
    let container: HTMLElement | null = null;

    if (typeof this.container === "string") {
      container = document.querySelector(this.container);
    } else {
      container = this.container;
    }

    if (!container) {
      throw new Error(`App container not found`);
    }

    return container;
  }
}
