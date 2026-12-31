import { hasOwnProperty } from "../../shared";
import { without } from "es-toolkit";
import { Compartment } from "../compartment";
import { globalsInES2015 } from "./global";
import type { Endowments } from "../membrane";
import { Membrane } from "../membrane";
import { array2TruthyObject } from "../../shared";

const whitelistBOMAPIs = ["requestAnimationFrame", "cancelAnimationFrame"];

export class Sandbox extends Compartment {
  private readonly membrane: Membrane;

  readonly name: string;

  constructor(name: string, globals: Endowments, incubatorContext: WindowProxy = window) {
    const getRealmGlobal = () => realmContext;
    const getTopValue = (p: "top" | "parent"): WindowProxy => {
      // if your master app in an iframe context, allow these props escape the sandbox
      if (incubatorContext === incubatorContext.parent) {
        return realmContext;
      }
      return incubatorContext[p]!;
    };

    const intrinsics: Record<string, PropertyDescriptor> = {
      // avoid who using window.window or window.self to escape the sandbox environment to touch the real window
      // see https://github.com/eligrey/FileSaver.js/blob/master/src/FileSaver.js#L13
      window: { get: getRealmGlobal, enumerable: true, configurable: false },
      self: { get: getRealmGlobal, enumerable: true, configurable: false },
      globalThis: { get: getRealmGlobal, enumerable: false, configurable: true },

      // proxy.hasOwnProperty would invoke getter firstly, then its value represented as incubatorContext.hasOwnProperty
      hasOwnProperty: {
        value: function hasOwnPropertyImpl(this: unknown, key: PropertyKey): boolean {
          // calling from hasOwnProperty.call(obj, key)
          if (this !== realmContext && this !== null && typeof this === "object") {
            return hasOwnProperty(this, key);
          }

          return hasOwnProperty(target, key) || hasOwnProperty(incubatorContext, key);
        },
        writable: true,
        enumerable: false,
        configurable: true,
      },

      // eslint-disable-next-line no-eval
      eval: { value: eval, writable: true, enumerable: false, configurable: true },

      top: {
        get() {
          return getTopValue("top");
        },
        configurable: false,
        enumerable: true,
      },
      parent: {
        get() {
          return getTopValue("parent");
        },
        configurable: false,
        enumerable: true,
      },

      // Temporarily occupy the document as it may be modified later
      document: { value: document, writable: true, enumerable: true, configurable: true },
    };

    const constantNames = Array.from(
      new Set(Object.keys(intrinsics).concat(globalsInES2015).concat(whitelistBOMAPIs)),
    );
    // intrinsics should not be escaped from sandbox
    const unscopables = array2TruthyObject(without(constantNames, ...Object.keys(intrinsics)));
    const membrane = new Membrane(incubatorContext, unscopables, {
      whitelist: [],
      endowments: { ...intrinsics, ...globals },
    });

    const { realmContext, target } = membrane;

    super(realmContext);

    this.name = name;
    this.membrane = membrane;

    this.addConstantIntrinsicNames(constantNames);
  }

  get latestSetProp() {
    return this.membrane.latestSetProp;
  }

  addIntrinsics(intrinsics: Record<string, PropertyDescriptor>) {
    this.membrane.addIntrinsics(intrinsics);
  }

  active() {
    this.membrane.unlock();
  }

  inactive() {
    if (process.env.NODE_ENV === "development") {
      console.info(`[sandbox] ${this.name} modified global properties restore...`, [
        ...this.membrane.modifications.keys(),
      ]);
    }

    this.membrane.lock();
  }

  override dispose() {
    super.dispose();
    this.membrane.dispose();
  }
}
