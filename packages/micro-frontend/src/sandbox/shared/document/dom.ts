export function createHtmlTemplate(tags: { html?: string; head?: string; body?: string }) {
  const { html: htmlTag = "html", head: headTag = "head", body: bodyTag = "body" } = tags;

  const html = document.createElement(htmlTag);

  html.innerHTML = `
    <${headTag}></${headTag}>
    <${bodyTag}></${bodyTag}>
  `;

  return html;
}
