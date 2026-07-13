// document 代理属性
export const DOCUMENT_PROXY_PROPERTIES = {
  // 需要从子应用中获取的属性
  shadowProperties: [
    "activeElement",
    "childElementCount",
    "children",
    "firstElementChild",
    "firstChild",
    "fullscreenElement",
    "lastElementChild",
    "pictureInPictureElement",
    "pointerLockElement",
  ],

  // 需要从子应用中获取的方法
  shadowMethods: [
    "append",
    "contains",
    "getSelection",
    "createRange",
    "elementFromPoint",
    "elementsFromPoint",
    "getAnimations",
    "replaceChildren",
  ],
};
