// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from "vite-plus/test";
import type { Sandbox } from "../src/sandbox/core/sandbox/index.ts";

const replaceOwnProperty = (target: object, property: PropertyKey, value: unknown) => {
  const descriptor = Object.getOwnPropertyDescriptor(target, property);
  Object.defineProperty(target, property, {
    configurable: true,
    writable: true,
    value,
  });
  return () => {
    if (descriptor) {
      Object.defineProperty(target, property, descriptor);
    } else {
      Reflect.deleteProperty(target, property);
    }
  };
};

const createProxyDocumentHarness = () => {
  const container = document.createElement("div");
  const containerHead = document.createElement("app-head") as HTMLHeadElement;
  const containerBody = document.createElement("app-body") as HTMLBodyElement;
  container.append(containerHead, containerBody);

  const proxyWindow = { document } as unknown as WindowProxy;
  const sandbox = {
    active: true,
    globalThis: proxyWindow,
    name: "host-patch-test",
    addIntrinsics(intrinsics: Record<string, PropertyDescriptor>) {
      Object.defineProperties(proxyWindow, intrinsics);
    },
  } as unknown as Sandbox;

  return { container, containerBody, containerHead, proxyWindow, sandbox };
};

afterEach(() => {
  vi.resetModules();
});

test("window 监听补丁调用运行时加载前的宿主方法并保留接收者", async () => {
  vi.resetModules();
  const originalAdd = Reflect.get(window, "addEventListener") as Window["addEventListener"];
  const originalRemove = Reflect.get(
    window,
    "removeEventListener",
  ) as Window["removeEventListener"];
  const addReceivers: unknown[] = [];
  const removeReceivers: unknown[] = [];
  const patchedAdd = vi.fn(function (
    this: Window,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    addReceivers.push(this);
    return Reflect.apply(originalAdd, this, [type, listener, options]);
  });
  const patchedRemove = vi.fn(function (
    this: Window,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    removeReceivers.push(this);
    return Reflect.apply(originalRemove, this, [type, listener, options]);
  });
  const restoreAdd = replaceOwnProperty(window, "addEventListener", patchedAdd);
  const restoreRemove = replaceOwnProperty(window, "removeEventListener", patchedRemove);

  try {
    const { default: patchWindowListener } =
      await import("../src/sandbox/patchers/window/window-listener.ts");
    const proxyWindow = {} as WindowProxy;
    const free = patchWindowListener(proxyWindow);
    const listener = vi.fn();
    const errors: unknown[] = [];

    try {
      proxyWindow.addEventListener("review.window", listener);
      proxyWindow.removeEventListener("review.window", listener);
      free();
    } catch (error) {
      errors.push(error);
    }

    expect(errors).toEqual([]);
    expect(patchedAdd).toHaveBeenCalledOnce();
    expect(patchedRemove).toHaveBeenCalledOnce();
    expect(addReceivers).toEqual([window]);
    expect(removeReceivers).toEqual([window]);
  } finally {
    restoreRemove();
    restoreAdd();
  }
});

test("document、head 和 body 补丁保留宿主当前方法与接收者", async () => {
  vi.resetModules();
  const { container, containerBody, containerHead, proxyWindow, sandbox } =
    createProxyDocumentHarness();
  const originalDocumentAdd = Reflect.get(
    document,
    "addEventListener",
  ) as Document["addEventListener"];
  const originalDocumentRemove = Reflect.get(
    document,
    "removeEventListener",
  ) as Document["removeEventListener"];
  const originalHeadAppend = Reflect.get(
    document.head,
    "appendChild",
  ) as HTMLHeadElement["appendChild"];
  const originalHeadRemove = Reflect.get(
    document.head,
    "removeChild",
  ) as HTMLHeadElement["removeChild"];
  const originalBodyInsert = Reflect.get(
    document.body,
    "insertBefore",
  ) as HTMLBodyElement["insertBefore"];
  const documentAddReceivers: unknown[] = [];
  const documentRemoveReceivers: unknown[] = [];
  const headAppendReceivers: unknown[] = [];
  const headRemoveReceivers: unknown[] = [];
  const bodyInsertReceivers: unknown[] = [];
  const patchedDocumentAdd = vi.fn(function (
    this: Document,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    documentAddReceivers.push(this);
    return Reflect.apply(originalDocumentAdd, this, [type, listener, options]);
  });
  const patchedDocumentRemove = vi.fn(function (
    this: Document,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    documentRemoveReceivers.push(this);
    return Reflect.apply(originalDocumentRemove, this, [type, listener, options]);
  });
  const patchedHeadAppend = vi.fn(function (this: HTMLHeadElement, child: Node) {
    headAppendReceivers.push(this);
    return Reflect.apply(originalHeadAppend, this, [child]) as Node;
  });
  const patchedHeadRemove = vi.fn(function (this: HTMLHeadElement, child: Node) {
    headRemoveReceivers.push(this);
    return Reflect.apply(originalHeadRemove, this, [child]) as Node;
  });
  const patchedBodyInsert = vi.fn(function (
    this: HTMLBodyElement,
    newNode: Node,
    referenceNode: Node | null,
  ) {
    bodyInsertReceivers.push(this);
    return Reflect.apply(originalBodyInsert, this, [newNode, referenceNode]) as Node;
  });
  const restoreDocumentAdd = replaceOwnProperty(document, "addEventListener", patchedDocumentAdd);
  const restoreDocumentRemove = replaceOwnProperty(
    document,
    "removeEventListener",
    patchedDocumentRemove,
  );
  const restoreHeadAppend = replaceOwnProperty(document.head, "appendChild", patchedHeadAppend);
  const restoreHeadRemove = replaceOwnProperty(document.head, "removeChild", patchedHeadRemove);
  const restoreBodyInsert = replaceOwnProperty(document.body, "insertBefore", patchedBodyInsert);

  try {
    const { patchProxyDocument } =
      await import("../src/sandbox/patchers/document/proxy-document.ts");
    const free = patchProxyDocument(sandbox, () => container);
    const proxyDocument = proxyWindow.document;
    const listener = vi.fn();
    const headChild = document.createElement("div");
    const bodyChild = document.createElement("div");
    const errors: unknown[] = [];

    for (const operation of [
      () => proxyDocument.addEventListener("review.document", listener),
      () => proxyDocument.removeEventListener("review.document", listener),
      () => containerHead.appendChild(headChild),
      () => containerBody.insertBefore(bodyChild, null),
      () => containerHead.removeChild(headChild),
    ]) {
      try {
        operation();
      } catch (error) {
        errors.push(error);
      }
    }
    free();

    expect(errors).toEqual([]);
    expect(patchedDocumentAdd).toHaveBeenCalledOnce();
    expect(patchedDocumentRemove).toHaveBeenCalledOnce();
    expect(patchedHeadAppend).toHaveBeenCalledOnce();
    expect(patchedHeadRemove).toHaveBeenCalledOnce();
    expect(patchedBodyInsert).toHaveBeenCalledOnce();
    expect(documentAddReceivers).toEqual([document]);
    expect(documentRemoveReceivers).toEqual([document]);
    expect(headAppendReceivers).toEqual([containerHead]);
    expect(headRemoveReceivers).toEqual([containerHead]);
    expect(bodyInsertReceivers).toEqual([containerBody]);
    free();
  } finally {
    restoreBodyInsert();
    restoreHeadRemove();
    restoreHeadAppend();
    restoreDocumentRemove();
    restoreDocumentAdd();
  }
});

test("removeChild 对非容器子节点保持返回 undefined", async () => {
  vi.resetModules();
  const { container, containerHead, sandbox } = createProxyDocumentHarness();
  const { patchProxyDocument } = await import("../src/sandbox/patchers/document/proxy-document.ts");
  const free = patchProxyDocument(sandbox, () => container);
  const detachedChild = document.createElement("div");

  expect(containerHead.removeChild(detachedChild)).toBeUndefined();

  free();
});

test("window 监听补丁 free 时移除未手动解绑的普通与 capture 监听器", async () => {
  vi.resetModules();
  const { default: patchWindowListener } =
    await import("../src/sandbox/patchers/window/window-listener.ts");
  const proxyWindow = {} as WindowProxy;
  const free = patchWindowListener(proxyWindow);
  const bubbleListener = vi.fn();
  const captureListener = vi.fn();

  proxyWindow.addEventListener("p0.window.cleanup", bubbleListener);
  proxyWindow.addEventListener("p0.window.cleanup", captureListener, { capture: true });

  free();
  free();

  window.dispatchEvent(new Event("p0.window.cleanup"));
  expect(bubbleListener).not.toHaveBeenCalled();
  expect(captureListener).not.toHaveBeenCalled();
});

test("rewriteShadowDomEventTarget 对多监听器安全且结束后恢复原始 event.target", async () => {
  vi.resetModules();
  const { rewriteShadowDomEventTarget } =
    await import("../src/sandbox/patchers/window/window-listener.ts");
  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "open" });
  const inner = document.createElement("button");
  shadow.appendChild(inner);
  document.body.appendChild(host);

  const seenTargets: Array<EventTarget | null> = [];
  const wrappedA = rewriteShadowDomEventTarget((event) => {
    seenTargets.push(event.target);
  });
  const wrappedB = rewriteShadowDomEventTarget((event) => {
    seenTargets.push(event.target);
  });
  const hostListener = vi.fn((event: Event) => {
    seenTargets.push(event.target);
  });

  window.addEventListener("p0.shadow.click", wrappedA);
  window.addEventListener("p0.shadow.click", wrappedB);
  window.addEventListener("p0.shadow.click", hostListener);

  try {
    // 模拟浏览器在 Shadow DOM 边界将 event.target 重定向到宿主元素的行为
    const event = new Event("p0.shadow.click", { bubbles: false, composed: true });
    Object.defineProperty(event, "target", {
      value: host,
      configurable: true,
      writable: false,
    });
    Object.defineProperty(event, "composedPath", {
      value: () => [inner, shadow, host, document.body, document, window],
      configurable: true,
    });
    window.dispatchEvent(event);
    expect(seenTargets).toEqual([inner, inner, host]);
  } finally {
    window.removeEventListener("p0.shadow.click", wrappedA);
    window.removeEventListener("p0.shadow.click", wrappedB);
    window.removeEventListener("p0.shadow.click", hostListener);
    host.remove();
  }
});

test("proxyDocument 不污染宿主 document 的事件方法且 free 时自动清理监听器", async () => {
  vi.resetModules();
  const initialAddDescriptor = Object.getOwnPropertyDescriptor(document, "addEventListener");
  const initialRemoveDescriptor = Object.getOwnPropertyDescriptor(document, "removeEventListener");
  const { container, proxyWindow, sandbox } = createProxyDocumentHarness();
  const { patchProxyDocument } = await import("../src/sandbox/patchers/document/proxy-document.ts");

  const free = patchProxyDocument(sandbox, () => container);
  const proxyDocument = proxyWindow.document;

  expect(Object.getOwnPropertyDescriptor(document, "addEventListener")).toEqual(
    initialAddDescriptor,
  );
  expect(Object.getOwnPropertyDescriptor(document, "removeEventListener")).toEqual(
    initialRemoveDescriptor,
  );

  const customAdd = vi.fn();
  const docListener = vi.fn();
  proxyDocument.addEventListener("p0.doc.cleanup", docListener);
  proxyDocument.addEventListener("p0.doc.cleanup", docListener, { capture: true });
  (proxyDocument as { addEventListener: unknown }).addEventListener = customAdd;

  expect(Object.getOwnPropertyDescriptor(document, "addEventListener")).toEqual(
    initialAddDescriptor,
  );

  free();
  document.dispatchEvent(new Event("p0.doc.cleanup"));
  expect(docListener).not.toHaveBeenCalled();
  expect(customAdd).not.toHaveBeenCalled();
});
