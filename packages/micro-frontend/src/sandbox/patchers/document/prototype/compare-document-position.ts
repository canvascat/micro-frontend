import { nativeDocument } from "../../../global";

let isPatched = false;
let prevCompareDocumentPosition: typeof Node.prototype.compareDocumentPosition | undefined;

export function patch() {
  // patch Node.prototype.compareDocumentPosition to avoid type error
  if (!isPatched) {
    prevCompareDocumentPosition = Object.getOwnPropertyDescriptor(
      Node.prototype,
      "compareDocumentPosition",
    )?.value as typeof Node.prototype.compareDocumentPosition;
    const rawCompareDocumentPosition = prevCompareDocumentPosition;
    Node.prototype.compareDocumentPosition = function compareDocumentPosition(
      this: Node,
      node: Node,
    ) {
      const realNode = node instanceof Document ? nativeDocument : node;
      return rawCompareDocumentPosition.call(this, realNode);
    };
    isPatched = true;
  }

  return function free() {
    if (isPatched && prevCompareDocumentPosition) {
      Node.prototype.compareDocumentPosition = prevCompareDocumentPosition;
      prevCompareDocumentPosition = undefined;
      isPatched = false;
    }
  };
}
