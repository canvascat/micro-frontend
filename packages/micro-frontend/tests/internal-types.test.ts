// @vitest-environment happy-dom

import { expect, test } from "vite-plus/test";

type DoesNotExpose<T, Key extends PropertyKey> = Key extends keyof T ? false : true;

const internalFieldsStayPrivate: [
  DoesNotExpose<Window, "__QT_DEVELOPMENT__">,
  DoesNotExpose<HTMLElement, "__matched_deps__">,
] = [true, true];

test("内部运行时字段不污染浏览器全局类型", () => {
  expect(internalFieldsStayPrivate).toEqual([true, true]);
});
