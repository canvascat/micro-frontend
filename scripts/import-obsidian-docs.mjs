#!/usr/bin/env node
/**
 * 从 Obsidian 导入微前端技术文档到 apps/docs/archive，并清洗敏感信息。
 * 用法：node scripts/import-obsidian-docs.mjs [obsidian-micro-frontend-dir]
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir =
  process.argv[2] ?? "/Users/yz/M1T/workspace/obsidian/confluence-archive/micro-frontend";
const outDir = join(rootDir, "apps/docs/archive");
const attachmentsOut = join(outDir, "attachments");

if (!existsSync(sourceDir)) {
  console.error(`源目录不存在: ${sourceDir}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(attachmentsOut, { recursive: true });

function walk(dir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === "attachments") continue;
      entries.push(...walk(full));
    } else if (name.endsWith(".md")) {
      entries.push(full);
    }
  }
  return entries;
}

function rewriteMarkdown(text, destRel) {
  const depth = destRel.split(/[\\/]/).length - 1;
  const attachPrefix = depth > 0 ? `${"../".repeat(depth)}attachments/` : "./attachments/";

  let out = sanitizeText(text);

  // 图片嵌入 ![[...attachments/name.png]]
  out = out.replace(
    /!\[\[(?:confluence-archive\/micro-frontend\/)?attachments\/([^\]]+)\]\]/g,
    (_, file) => {
      const name = file.trim();
      return `![${name}](${attachPrefix}${name})`;
    },
  );

  // 双链 [[path|label]] / [[path]]（Obsidian 导出可能带 \|）
  out = out.replace(/\[\[([^\]|]+?)\\?\|([^\]]+)\]\]/g, (_, path, label) => {
    return `[${label}](${toArchiveHref(path, destRel)})`;
  });
  out = out.replace(/\[\[([^\]]+)\]\]/g, (_, path) => {
    const href = toArchiveHref(path, destRel);
    const label = basename(path.replace(/\/$/, "")).replace(/\.md$/, "");
    return `[${label}](${href})`;
  });

  return out;
}

function sanitizeText(text) {
  let out = text;

  // 去掉 Obsidian / 归档元数据 frontmatter
  out = out.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, "");

  // 内部链接直接去掉，不留“已脱敏”字样
  out = out.replace(/\[([^\]]*)\]\(https?:\/\/[^)]*qingteng\.cn[^)]*\)/gi, "$1");
  out = out.replace(/https?:\/\/[^\s)\]>"']*qingteng\.cn[^\s)\]>"']*/gi, "");
  out = out.replace(/qingteng\.cn/gi, "");

  // 内部仓库 / 包名 / 业务名
  out = out.replace(/\bqt-base\b/gi, "host-sdk");
  out = out.replace(/@qt\/base\b/gi, "@host/sdk");
  out = out.replace(/@qt\//gi, "@host/");
  out = out.replace(/\bWatchTower\b/g, "某些应用");
  out = out.replace(/\bwatchtower\b/gi, "demo-app");
  out = out.replace(/\bConsoleApp\b/g, "某些应用");
  out = out.replace(/\bconsole-app\b/gi, "demo-app");
  out = out.replace(/frontend-packages\/host-sdk/gi, "");
  out = out.replace(/frontend-archives\/[^\s)\]>"']+/gi, "");
  out = out.replace(/\bFE-\d+\b/g, "");
  out = out.replace(/\bqt_asset\b/g, "app_bundle");
  out = out.replace(/\bqt-agent\b/g, "demo-agent");
  out = out.replace(/host-sdk@v[\d.]+/gi, "host-sdk");

  // 版本化项目名（4.0 / 5.0 项目等）→ 某些项目；避开 puppeteer v5.4.0 这类版本号
  out = out.replace(/[45]\.0\s*项目/g, "某些项目");
  out = out.replace(/[45]\.0\s*架构升级/g, "某些项目架构升级");
  out = out.replace(/[45]\.0\s*架构/g, "某些项目架构");
  out = out.replace(/[45]\.0\s*微前端/g, "某些项目微前端");
  out = out.replace(/[45]\.0\s*联邦/g, "某些项目联邦");
  out = out.replace(/原\s*[45]\.0(?!\d)/g, "原某些项目");
  out = out.replace(/在\s*[45]\.0\s*的情况下/g, "在某些项目的情况下");
  out = out.replace(/在\s*[45]\.0\s*中/g, "在某些项目中");
  out = out.replace(/但是\s*[45]\.0\s*中/g, "但是某些项目中");
  out = out.replace(/与\s*[45]\.0(?!\d)/g, "与某些项目");
  out = out.replace(/是否是\s*[45]\.0(?!\d)/g, "是否是某些项目");
  out = out.replace(/由于\s*[45]\.0(?!\d)/g, "由于某些项目");
  out = out.replace(/目前\s*[45]\.0(?!\d)/g, "目前某些项目");
  out = out.replace(/做\s*[45]\.0(?!\d)/g, "做某些项目");
  out = out.replace(/([^\d.])([45]\.0)\s*中/g, "$1某些项目中");
  out = out.replace(/([^\d.])([45]\.0)\s*要/g, "$1某些项目要");
  out = out.replace(/([^\d.])([45]\.0)\s*新增/g, "$1某些项目新增");
  out = out.replace(/做\s+某些项目/g, "做某些项目");
  out = out.replace(/查看\s+某些项目/g, "查看某些项目");
  out = out.replace(/某些项目\s+新增/g, "某些项目新增");
  out = out.replace(/某些项目\s+要/g, "某些项目要");

  // 去掉口令与“脱敏 / 本地归档 / 溯源”相关说明
  out = out.replace(/^.*账号密码.*$/gm, "");
  out = out.replace(/\badmin\s*\/\s*\S+/gi, "");
  out = out.replace(/Qtpf@[^\s)]+/gi, "");
  out = out.replace(/^>\s*本地归档.*$/gm, "");
  out = out.replace(/^>\s*脱敏说明：.*$/gm, "");
  out = out.replace(/^>\s*.*溯源见文首.*$/gm, "");
  out = out.replace(/^.*内部链接已脱敏.*$/gm, "");
  out = out.replace(/（内部链接已脱敏）/g, "");
  out = out.replace(/内部链接已脱敏/g, "");
  out = out.replace(/\[已脱敏[^\]]*\]/g, "");
  out = out.replace(/已脱敏/g, "");
  out = out.replace(/^父页正文为空。.*$/gm, "");
  out = out.replace(/原页正文为空，以下为子页归档。/g, "以下为问题条目索引。");
  out = out.replace(/不必再打开 Confluence。?/g, "");
  out = out.replace(/\*\*阅读约定：只看本目录即可了解专题内容\*\*，?/g, "");
  out = out.replace(/文中交叉引用均为本地双链；?/g, "");
  out = out.replace(/实现处有代码说明；?/g, "");
  out = out.replace(/原 Draw\.io 已用 Mermaid \+ 导出 PNG 保留。?/g, "");
  out = out.replace(/并已下载配图与流程图到 `attachments\/`。?/g, "");
  out = out.replace(/本目录归档其下全部子页，?/g, "");
  out = out.replace(/外部 Demo（需内网，未镜像）：.*/g, "");
  out = out.replace(/^[ \t]*[-*]\s+\w[\w\s]*:\s*$/gm, "");
  out = out.replace(/^.*代码改造地址\s*$/gm, "");
  out = out.replace(/^改造代码地址\s*$/gm, "");

  // Obsidian callout → VitePress 容器（简单映射）
  out = out.replace(/^>\s*\[!(\w+)\][^\n]*\n((?:>.*\n?)*)/gm, (_, type, body) => {
    const mapped = { tip: "tip", note: "info", warning: "warning", danger: "danger", info: "info" };
    const container = mapped[String(type).toLowerCase()] ?? "info";
    const lines = body
      .split("\n")
      .map((line) => line.replace(/^>\s?/, ""))
      .filter((line, i, arr) => !(i === arr.length - 1 && line === ""));
    return `::: ${container}\n${lines.join("\n")}\n:::\n`;
  });

  // 相对链接去掉误加的尾斜杠，避免 VitePress 解析成 .../index
  out = out.replace(/\]\((\.[^)\s#]+)\/\)/g, "]($1)");
  out = out.replace(/\]\((\.\/problems\/00-index)\)/g, "](./problems/)");
  out = out.replace(/\]\((\.\.\/problems\/00-index)\)/g, "](../problems/)");

  // 清理空列表项 / 多余空行
  out = out.replace(/^[ \t]*[-*]\s*$/gm, "");
  out = out.replace(/\n{3,}/g, "\n\n");
  return formatMarkdown(out);
}

/**
 * 统一归档 Markdown 排版：
 * - 不间断空格、标题多余空白
 * - 2 空格缩进的嵌套「1.」转为 4 空格无序列表（符合 CommonMark）
 * - 顶层有序列表连续编号，并去掉条目间空行
 * - 去掉脱敏后空掉的 Demo 段落
 */
function formatMarkdown(text) {
  let out = text.replace(/\u00a0/g, " ");
  out = out.replace(/目前\s+某些项目/g, "目前某些项目");
  out = out.replace(/原某些项目\s+/g, "原某些项目");
  out = out.replace(/^##\s+Demo 地址\n+(?:[ \t]*[-*].*\n+)*/im, "");

  const lines = out.split("\n");
  const result = [];
  let inFence = false;
  let topIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const fence = line.trimStart().startsWith("```");
    if (fence) {
      inFence = !inFence;
      topIndex = 0;
      result.push(line);
      continue;
    }
    if (inFence) {
      result.push(line);
      continue;
    }

    line = line.replace(/[ \t]+$/g, "");
    line = line.replace(/^(#{1,6})[ \t]+/, (_, hashes) => `${hashes} `);

    const numbered = line.match(/^([ \t]*)(\d+)\.[ \t]+(.*)$/);
    if (numbered) {
      const indentCols = numbered[1].replace(/\t/g, "  ").length;
      const body = numbered[3].trim().replace(/ {2,}/g, " ");
      const level = Math.floor(indentCols / 2);
      if (level === 0) {
        topIndex += 1;
        result.push(`${topIndex}. ${body}`);
      } else {
        result.push(`${"    ".repeat(level)}- ${body}`);
      }
      continue;
    }

    const bullet = line.match(/^([ \t]*)[-*][ \t]+(.*)$/);
    if (bullet) {
      const indentCols = bullet[1].replace(/\t/g, "  ").length;
      const body = bullet[2].trim().replace(/ {2,}/g, " ");
      const level = Math.floor(indentCols / 2);
      result.push(level === 0 ? `- ${body}` : `${"    ".repeat(level)}- ${body}`);
      continue;
    }

    if (line.trim() === "") {
      // 列表项之间的空行会拆开嵌套，直接丢掉
      const prev = result[result.length - 1] ?? "";
      const next = lines[i + 1] ?? "";
      const prevIsList = /^(\d+\.|[ \t]*- )/.test(prev);
      const nextIsList = /^[ \t]*(\d+\.|[-*])\s/.test(next);
      if (prevIsList && nextIsList) continue;
      topIndex = 0;
      result.push("");
      continue;
    }

    topIndex = 0;
    if (line.includes("|")) {
      result.push(line);
      continue;
    }
    result.push(line.replace(/ {2,}/g, " "));
  }

  out = result.join("\n");
  out = ensureHeadingSpacing(out);
  out = dropEmptyHeadings(out);
  out = out.replace(/\n{3,}/g, "\n\n");
  return `${out.trim()}\n`;
}

function headingLevel(line) {
  const match = line.match(/^(#{1,6}) /);
  return match ? match[1].length : 0;
}

/** 仅删除后面紧跟同级或更高级标题、中间没有正文的空小节 */
function dropEmptyHeadings(text) {
  const lines = text.split("\n");
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const level = headingLevel(lines[i]);
    if (!level || level === 1) {
      kept.push(lines[i]);
      continue;
    }
    let j = i + 1;
    while (j < lines.length && lines[j].trim() === "") j += 1;
    const nextLevel = j < lines.length ? headingLevel(lines[j]) : 1;
    if (nextLevel && nextLevel <= level) continue;
    kept.push(lines[i]);
  }
  return kept.join("\n");
}

function ensureHeadingSpacing(text) {
  const lines = text.split("\n");
  const kept = [];
  for (const line of lines) {
    const isHeading = headingLevel(line) > 0;
    const prev = kept[kept.length - 1];
    if (isHeading && prev && prev.trim() !== "" && headingLevel(prev) === 0) {
      kept.push("");
    }
    kept.push(line);
  }
  return kept.join("\n");
}

function toArchiveHref(rawPath, fromRel) {
  let path = rawPath.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  path = path.replace(/^confluence-archive\/micro-frontend\/?/, "");
  path = path.replace(/\.md$/, "");
  const fromDir = dirname(fromRel).replace(/\\/g, "/");
  const prefix = fromDir === "." ? "./" : "../";

  if (path === "00-index" || path === "") return fromDir === "problems" ? "../" : "./";
  if (path === "problems/00-index") return `${prefix}problems/`;
  if (path.startsWith("problems/")) {
    const rest = path.slice("problems/".length).replace(/\/+$/, "");
    if (rest === "00-index" || rest === "") return `${prefix}problems/`;
    return fromDir === "problems" ? `./${rest}` : `${prefix}problems/${rest}`;
  }
  return fromDir === "problems" ? `../${path}` : `./${path}`;
}

function rewriteIndexName(relPath) {
  if (relPath === "00-index.md") return "index.md";
  if (relPath === join("problems", "00-index.md") || relPath === "problems/00-index.md") {
    return join("problems", "index.md");
  }
  return relPath;
}

// 复制被引用到的 png（以及全部 png，避免漏图）
const attachSrc = join(sourceDir, "attachments");
if (existsSync(attachSrc)) {
  for (const name of readdirSync(attachSrc)) {
    if (!name.toLowerCase().endsWith(".png")) continue;
    copyFileSync(join(attachSrc, name), join(attachmentsOut, name));
  }
}

for (const file of walk(sourceDir)) {
  const rel = relative(sourceDir, file);
  const destRel = rewriteIndexName(rel);
  const dest = join(outDir, destRel);
  mkdirSync(dirname(dest), { recursive: true });
  const sanitized = rewriteMarkdown(readFileSync(file, "utf8"), destRel.replace(/\\/g, "/"));
  writeFileSync(dest, sanitized, "utf8");
}

const mdCount = walk(outDir).length;
const pngCount = existsSync(attachmentsOut)
  ? readdirSync(attachmentsOut).filter((n) => n.endsWith(".png")).length
  : 0;
console.log(`已导入文档到 ${outDir}`);
console.log(`  markdown: ${mdCount}`);
console.log(`  png: ${pngCount}`);
