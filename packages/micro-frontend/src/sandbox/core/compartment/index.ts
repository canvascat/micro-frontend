import { nativeWindow } from "../../global";

const compartmentGlobalIdPrefix = "__compartment_globalThis__";
const compartmentGlobalIdSuffix = "__";
const getCompartmentGlobalId = (id: number): CompartmentGlobalId =>
  `${compartmentGlobalIdPrefix}${String(id)}${compartmentGlobalIdSuffix}`;
type CompartmentGlobalId =
  `${typeof compartmentGlobalIdPrefix}${string}${typeof compartmentGlobalIdSuffix}`;
type CompartmentWindow = Window & Partial<Record<CompartmentGlobalId, WindowProxy>>;
const compartmentWindow = nativeWindow as unknown as CompartmentWindow;

let compartmentCounter = 0;

export class Compartment {
  /**
   * Since the time of execution of the code in Compartment is determined by the browser, a unique compartmentSpecifier should be generated in Compartment
   */
  private readonly id: CompartmentGlobalId;

  private readonly _globalThis: WindowProxy;

  private constantIntrinsicNames: string[] = [];

  constructor(globalProxy: WindowProxy) {
    this._globalThis = globalProxy;

    // make sure the compartmentSpecifier is unique
    while (compartmentWindow[getCompartmentGlobalId(compartmentCounter)]) {
      compartmentCounter++;
    }
    this.id = getCompartmentGlobalId(compartmentCounter);
    compartmentWindow[this.id] = globalProxy;
  }

  get globalThis(): WindowProxy {
    return this._globalThis;
  }

  protected addConstantIntrinsicNames(intrinsics: string[]): void {
    this.constantIntrinsicNames = [...intrinsics, ...this.constantIntrinsicNames];
  }

  makeEvaluateFactory(source: string, sourceURL?: string): string {
    const sourceMapURL = sourceURL
      ? `//# sourceURL=${sourceURL}\n//# sourceMappingURL=${sourceURL}.map\n`
      : "";

    const globalObjectOptimizer = this.constantIntrinsicNames.length
      ? `const {${this.constantIntrinsicNames.join(",")}} = this;`
      : "";

    // 执行完成后移除 script
    const removeScriptNode = `\n;(function(){var s=document.currentScript;if(s){s.remove();}})()`;

    return `;(function(){with(this){${globalObjectOptimizer}${source}\n${sourceMapURL}}}).bind(window.${this.id})();${removeScriptNode}`;
  }

  // TODO
  evaluate(source: string, sourceURL?: string): void {
    const codeFactory = this.makeEvaluateFactory(source, sourceURL);
    const { document } = this.globalThis;
    const script = document.createElement("script");
    script.textContent = codeFactory;
    document.head.appendChild(script);
  }

  dispose() {
    delete compartmentWindow[this.id];
  }
}
