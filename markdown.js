/** 以 DOM 文本节点渲染本地研究笔记；不执行 HTML，也不产生外部链接。 */
function element(tag, text) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
}

function inline(parent, text) {
  const pattern = /(`+)([^`]+)\1|\*\*(.+?)\*\*|__(.+?)__|\[([^\]]+)\]\(([^)]+)\)|\*([^*]+)\*/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    appendText(parent, text.slice(cursor, match.index));
    const content = match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[7];
    const tag = match[2] ? 'code' : match[3] || match[4] ? 'strong' : match[7] ? 'em' : 'span';
    const child = element(tag);
    if (tag === 'code' || tag === 'span') appendText(child, content);
    else inline(child, content);
    if (tag === 'code' && /\b(?:[a-f0-9]{40,64}|(?:posterior|policy|seed)-[A-Za-z0-9_-]+)\b/i.test(content)) { child.className = 'hash-value'; child.title = content; }
    parent.append(child);
    cursor = match.index + match[0].length;
  }
  appendText(parent, text.slice(cursor));
}

/** 长哈希显示省略文本，title 保留可核验的完整值。 */
function appendText(parent, text) {
  let cursor = 0;
  for (const match of text.matchAll(/\b(?:[a-f0-9]{40,64}|(?:posterior|policy|seed)-[A-Za-z0-9_-]+)\b/gi)) {
    parent.append(document.createTextNode(text.slice(cursor, match.index)));
    const hash = element('span', match[0]); hash.className = 'hash-value'; hash.title = match[0]; parent.append(hash);
    cursor = match.index + match[0].length;
  }
  parent.append(document.createTextNode(text.slice(cursor)));
}

function cells(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(value => value.trim().replace(/\\\|/g, '|'));
}

/** 支持标题、表格、代码块、引用及嵌套列表；不支持的语法安全保留为文字。 */
export function renderMarkdown(markdown) {
  const root = element('div'); root.className = 'markdown-body';
  const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
  let index = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) index = end + 1;
  }
  const isTableRule = line => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line || '');
  const isBlock = line => /^\s*(?:#{1,6}\s|```|~~~|>|[-*+]\s|\d+[.)]\s|---\s*$|\*\*\*\s*$)/.test(line);
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    const fence = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const content = []; index++;
      while (index < lines.length && !lines[index].trim().startsWith(fence[1])) content.push(lines[index++]);
      index++;
      const pre = element('pre'); pre.tabIndex = 0;
      const code = element('code', content.join('\n')); pre.append(code); root.append(pre); continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) { const h = element(`h${Math.min(6, heading[1].length + 1)}`); inline(h, heading[2]); root.append(h); index++; continue; }
    if (isTableRule(lines[index + 1]) && line.includes('|')) {
      const wrap = element('div'); wrap.className = 'table-wrap'; wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', '文档表格');
      const table = element('table'); const head = element('thead'); const tr = element('tr');
      cells(line).forEach(value => { const th = element('th'); th.scope = 'col'; inline(th, value); tr.append(th); }); head.append(tr); table.append(head); index += 2;
      const body = element('tbody');
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        const row = element('tr'); cells(lines[index++]).forEach(value => {
          const td = element('td'); inline(td, value);
          if (/^(?:[—−–]|N\/A|null|[-+−]?\d[\d\s.,%()+/−–-]*)$/.test(td.textContent.trim())) td.className = 'numeric';
          row.append(td);
        }); body.append(row);
      }
      table.append(body); wrap.append(table); root.append(wrap); continue;
    }
    if (/^\s*>/.test(line)) {
      const quotes = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quotes.push(lines[index++].replace(/^\s*>\s?/, ''));
      const quote = element('blockquote'); quote.append(renderMarkdown(quotes.join('\n'))); root.append(quote); continue;
    }
    if (/^\s*(?:[-*+]\s|\d+[.)]\s)/.test(line)) {
      const stack = [];
      while (index < lines.length) {
        const item = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!item) break;
        const indent = item[1].length; const tag = /^\d/.test(item[2]) ? 'ol' : 'ul';
        while (stack.length && (indent < stack.at(-1).indent || (indent === stack.at(-1).indent && tag !== stack.at(-1).tag))) stack.pop();
        if (!stack.length || indent > stack.at(-1).indent) {
          const list = element(tag); const parent = stack.length ? stack.at(-1).last || stack.at(-1).list : root;
          if (tag === 'ol') list.start = parseInt(item[2], 10);
          parent.append(list); stack.push({ indent, tag, list });
        }
        const li = element('li'); inline(li, item[3]); stack.at(-1).list.append(li); stack.at(-1).last = li; index++;
      }
      continue;
    }
    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) { root.append(element('hr')); index++; continue; }
    const paragraph = [line]; index++;
    while (index < lines.length && lines[index].trim() && !isBlock(lines[index]) && !isTableRule(lines[index + 1])) paragraph.push(lines[index++]);
    const p = element('p'); inline(p, paragraph.join('\n')); root.append(p);
  }
  return root;
}
