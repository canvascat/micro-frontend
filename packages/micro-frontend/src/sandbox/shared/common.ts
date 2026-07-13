export const {
  create,
  defineProperty,
  getOwnPropertyDescriptor,
  getOwnPropertyNames,
  freeze,
  keys,
} = Object;
export const hasOwnProperty = (caller: unknown, p: PropertyKey) =>
  Object.prototype.hasOwnProperty.call(caller, p);

export class Deferred<T> {
  promise: Promise<T>;

  #status: "pending" | "fulfilled" | "rejected" = "pending";

  resolve!: (value: T | PromiseLike<T>) => void;

  reject!: (reason?: unknown) => void;

  constructor() {
    this.promise = new Promise((resolve, reject) => {
      this.resolve = (value: T | PromiseLike<T>) => {
        this.#status = "fulfilled";
        resolve(value);
      };
      this.reject = (reason?: unknown) => {
        this.#status = "rejected";
        reject(reason);
      };
    });
  }

  isSettled(): boolean {
    return this.#status !== "pending";
  }
}

export async function waitUntilSettled(promise: Promise<void>): Promise<void> {
  try {
    await promise;
  } catch (e) {
    if (process.env.NODE_ENV === "development") {
      console.warn("waitUntilSettled error", e);
    }
  }
}

export function getEntireUrl(uri: string, baseURI: string): string {
  const publicPath = new URL(baseURI, window.location.href);
  const entireUrl = new URL(uri, publicPath.toString());
  return entireUrl.toString();
}

/**
 * Check if the running environment support qiankun 3.0
 *
 */
export function isRuntimeCompatible(): boolean {
  return (
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    typeof Proxy === "function" &&
    typeof TransformStream === "function" &&
    typeof URL?.createObjectURL === "function"
  );
}

const fnRegexCheckCacheMap = new WeakMap<CallableFunction, boolean>();
/**
 * 1. has prototype and prototype has defined a series of non-constructor attributes
 * 2. The function name starts with a capital letter
 * 3. class function
 * If one of them is satisfied, it can be regarded as a constructor function
 * @param fn
 */
export function isConstructable(fn: CallableFunction): fn is CallableFunction {
  // prototype methods might be changed while code running, so we need check it every time
  const hasPrototypeMethods =
    (<unknown>fn.prototype)?.constructor === fn &&
    Object.getOwnPropertyNames(fn.prototype).length > 1;

  if (hasPrototypeMethods) return true;

  const cachedResult = fnRegexCheckCacheMap.get(fn);
  if (typeof cachedResult !== "undefined") {
    return cachedResult;
  }

  // fn.toString has a significant performance overhead, if hasPrototypeMethods check not passed, we will check the function string with regex
  const fnString = fn.toString();
  const constructableFunctionRegex = /^function\b\s[A-Z].*/;
  const classRegex = /^class\b/;
  const constructable = constructableFunctionRegex.test(fnString) || classRegex.test(fnString);

  fnRegexCheckCacheMap.set(fn, constructable);
  return constructable;
}

const callableFnCacheMap = new WeakMap<CallableFunction, boolean>();

export function isCallable(fn: unknown): fn is CallableFunction {
  if (callableFnCacheMap.has(fn as CallableFunction)) {
    return true;
  }

  /*
   * We can not use typeof to confirm it is function as in some safari version
   * typeof document.all === 'undefined' // true
   * typeof document.all === 'function' // true
   */
  const callable = typeof fn === "function" && fn instanceof Function;
  if (callable) {
    callableFnCacheMap.set(fn, callable);
  }
  return callable;
}

const frozenPropertyCacheMap = new WeakMap<object, Record<PropertyKey, boolean>>();

export function isPropertyFrozen(target: object, p?: PropertyKey): boolean {
  if (!p) {
    return false;
  }

  const targetPropertiesFromCache = frozenPropertyCacheMap.get(target) || {};

  if (targetPropertiesFromCache[p]) {
    return targetPropertiesFromCache[p];
  }

  const propertyDescriptor = getOwnPropertyDescriptor(target, p);
  const frozen = Boolean(
    propertyDescriptor &&
    propertyDescriptor.configurable === false &&
    (propertyDescriptor.writable === false || (propertyDescriptor.get && !propertyDescriptor.set)),
  );

  targetPropertiesFromCache[p] = frozen;
  frozenPropertyCacheMap.set(target, targetPropertiesFromCache);

  return frozen;
}

const boundedMap = new WeakMap<CallableFunction, boolean>();

export function isBoundedFunction(fn: CallableFunction): fn is CallableFunction {
  const cachedValue = boundedMap.get(fn);
  if (typeof cachedValue !== "undefined") {
    return cachedValue;
  }
  /*
   indexOf is faster than startsWith
   see https://jsperf.com/string-startswith/72
   */
  const bounded = fn.name.indexOf("bound ") === 0 && !hasOwnProperty(fn, "prototype");
  boundedMap.set(fn, bounded);
  return bounded;
}

/**
 * transform the array to a truthy object for better performance with in operator check later
 * @param array
 */
export function array2TruthyObject(array: string[]): Record<string, true> {
  return array.reduce(
    (obj, key) => {
      obj[key] = true;
      return obj;
    },
    // Notes that babel will transpile spread operator to Object.assign({}, ...args), which will keep the prototype of Object in merged object,
    // while this result used as Symbol.unscopables, it will make properties in Object.prototype always be escaped from proxy sandbox as unscopables check will look up prototype chain as well,
    // such as hasOwnProperty, toString, valueOf, etc.
    // so we should use Object.create(null) to create a pure object without prototype chain here.
    Object.create(null) as Record<string, true>,
  );
}
