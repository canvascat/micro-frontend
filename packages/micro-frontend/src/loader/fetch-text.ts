export async function fetchText(
  url: string,
  resource: "HTML" | "样式表" | "脚本",
  init?: RequestInit,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new Error(`${resource} 加载失败: ${url}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`${resource} 加载失败 (${response.status}): ${url}`);
  }
  return response.text();
}
