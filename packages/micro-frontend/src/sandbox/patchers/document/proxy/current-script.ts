export function resolveScript<T extends HTMLScriptElement | null>(script: T) {
  if (!script) return script;

  if (script.dataset.src) {
    const cloneScript = script.cloneNode(true) as HTMLScriptElement;
    cloneScript.setAttribute("src", cloneScript.dataset.src!);
    return cloneScript;
  }

  return script;
}

// TODO: webpack 相对路径依赖于 currentScript / script.src
export function getScripts(container: HTMLElement) {
  const scripts = container.querySelectorAll("script");
  const cloneScripts: HTMLScriptElement[] = [];
  scripts.forEach((script: HTMLScriptElement) => {
    cloneScripts.push(resolveScript(script));
  });

  return cloneScripts;
}
