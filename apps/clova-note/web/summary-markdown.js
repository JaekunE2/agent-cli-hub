'use strict';

function renderSummaryMarkdown(markdown) {
  const article = document.createElement('article');
  article.className = 'summary-document';
  let list;
  let paragraph;
  let code;
  for (const line of String(markdown).split(/\r?\n/)) {
    if (/^\s*~~~|^\s*```/.test(line)) {
      if (code) code = null;
      else {
        code = document.createElement('code');
        article.appendChild(document.createElement('pre')).append(code);
      }
      list = paragraph = null;
      continue;
    }
    if (code) {
      code.append(line + '\n');
      continue;
    }
    if (!line.trim()) {
      paragraph = null;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const item = /^\s*([-*+]|\d+[.)])\s+(.+)$/.exec(line);
    if (heading) {
      list = paragraph = null;
      const node = document.createElement(heading[1].length < 3 ? 'h2' : 'h3');
      const timed = /^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/.exec(heading[2]);
      if (timed) {
        const stamp = document.createElement('span');
        stamp.className = 'summary-time';
        stamp.textContent = timed[1];
        node.append(stamp, ' ');
      }
      appendSummaryText(node, timed ? timed[2] : heading[2]);
      article.append(node);
    } else if (item) {
      paragraph = null;
      const ordered = /^\d/.test(item[1]);
      const tag = ordered ? 'OL' : 'UL';
      if (list?.tagName !== tag) {
        list = document.createElement(tag.toLowerCase());
        if (ordered) list.start = parseInt(item[1], 10);
        article.append(list);
      }
      appendSummaryText(list.appendChild(document.createElement('li')), item[2]);
    } else {
      list = null;
      if (!paragraph) paragraph = article.appendChild(document.createElement('p'));
      else paragraph.append(' ');
      appendSummaryText(paragraph, line.trim());
    }
  }
  return article;
}

function appendSummaryText(node, text) {
  let from = 0;
  for (const match of text.matchAll(/\*\*([^*]+)\*\*|`([^`]+)`/g)) {
    node.append(text.slice(from, match.index));
    const inline = document.createElement(match[1] ? 'strong' : 'code');
    inline.textContent = match[1] || match[2];
    node.append(inline);
    from = match.index + match[0].length;
  }
  node.append(text.slice(from));
}
