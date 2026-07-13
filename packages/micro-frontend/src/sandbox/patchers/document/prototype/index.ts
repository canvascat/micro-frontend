import { patch as patchMutationObserver } from "./mutation-observer";
import { patch as patchCompareDocumentPosition } from "./compare-document-position";
import { patch as patchParentNode } from "./parent-node";

export function patchPrototypes() {
  const unpatchMutationObserver = patchMutationObserver();
  const unpatchCompareDocumentPosition = patchCompareDocumentPosition();
  const unpatchParentNode = patchParentNode();

  return function free() {
    unpatchMutationObserver();
    unpatchCompareDocumentPosition();
    unpatchParentNode();
  };
}
