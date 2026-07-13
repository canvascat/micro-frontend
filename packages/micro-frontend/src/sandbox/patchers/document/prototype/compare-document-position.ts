import { nativeDocument } from "../../../global";

const patchCacheWeakMap = new WeakMap<object, unknown>();

export function patch() {
  // patch Node.prototype.compareDocumentPosition to avoid type error
  const prevCompareDocumentPosition = Object.getOwnPropertyDescriptor(
    Node.prototype,
    "compareDocumentPosition",
  )?.value as typeof Node.prototype.compareDocumentPosition;
  if (!patchCacheWeakMap.has(prevCompareDocumentPosition)) {
    const compareDocumentPosition = function compareDocumentPosition(this: Node, node: Node) {
      const realNode = node instanceof Document ? nativeDocument : node;
      return prevCompareDocumentPosition.call(this, realNode);
    };
    Node.prototype.compareDocumentPosition = compareDocumentPosition;
    patchCacheWeakMap.set(prevCompareDocumentPosition, compareDocumentPosition);
  }

  return function free() {
    Node.prototype.compareDocumentPosition = prevCompareDocumentPosition;
    patchCacheWeakMap.delete(prevCompareDocumentPosition);
  };
}
