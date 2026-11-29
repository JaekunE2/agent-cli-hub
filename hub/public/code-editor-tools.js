'use strict';

window.HUB_EDITOR_TOOLS = (() => {
  const tokens = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|async|await|class|import|export|from|if|else|for|while|new|true|false|null|def|None|True|False|try|catch|throw|in|of|extends|public|static|void|int|interface|type)\b|\b\d+(?:\.\d+)?\b)/g;
  function highlight(text, file) {
    if (text.length > 200000 || !/\.(?:[cm]?[jt]sx?|py|json|ya?ml|sh|ps1|java|cs|cpp|go|rs)$/i.test(file)) return null;
    let out = '';
    let offset = 0;
    for (const hit of text.matchAll(tokens)) {
      const t = hit[0];
      const kind = /^[#/]/.test(t) ? 'comment' : /^["'`]/.test(t) ? 'string' : /^\d/.test(t) ? 'number' : 'keyword';
      out += esc(text.slice(offset, hit.index)) + `<span class="cw-token-${kind}">${esc(t)}</span>`;
      offset = hit.index + t.length;
    }
    return out + esc(text.slice(offset)) + '\n';
  }

  function diff(old, current) {
    const a = old.replace(/\r\n/g, '\n').split('\n');
    const b = current.replace(/\r\n/g, '\n').split('\n');
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let tail = 0;
    while (tail < a.length - start && tail < b.length - start && a.at(-1 - tail) === b.at(-1 - tail)) tail++;
    const oldLines = a.slice(start, a.length - tail);
    const newLines = b.slice(start, b.length - tail);
    if (!oldLines.length && !newLines.length) return '변경점이 없습니다.';
    if ((oldLines.length + 1) * (newLines.length + 1) > 1000000) {
      return [...oldLines.map(line => '- ' + line), ...newLines.map(line => '+ ' + line)].join('\n');
    }
    const width = newLines.length + 1;
    const matches = new Uint16Array((oldLines.length + 1) * width);
    for (let i = oldLines.length - 1; i >= 0; i--) {
      for (let j = newLines.length - 1; j >= 0; j--) {
        const at = i * width + j;
        matches[at] = oldLines[i] === newLines[j] ? 1 + matches[at + width + 1]
          : Math.max(matches[at + 1], matches[at + width]);
      }
    }
    const result = [];
    let i = 0;
    let j = 0;
    while (i < oldLines.length || j < newLines.length) {
      if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
        result.push('  ' + oldLines[i++]);
        j++;
      } else if (i < oldLines.length && (j === newLines.length ||
          matches[(i + 1) * width + j] >= matches[i * width + j + 1])) {
        result.push('- ' + oldLines[i++]);
      } else {
        result.push('+ ' + newLines[j++]);
      }
    }
    return result.join('\n');
  }

  function find(ta, query, { replace, backwards = false } = {}) {
    if (!query) return false;
    if (typeof replace === 'string' && ta.value.slice(ta.selectionStart, ta.selectionEnd) === query) {
      ta.setRangeText(replace, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    let at;
    if (backwards) {
      at = ta.selectionStart ? ta.value.lastIndexOf(query, ta.selectionStart - 1) : -1;
      if (at < 0) at = ta.value.lastIndexOf(query);
    } else {
      at = ta.value.indexOf(query, ta.selectionEnd);
      if (at < 0) at = ta.value.indexOf(query);
    }
    if (at < 0) return false;
    ta.focus();
    ta.setSelectionRange(at, at + query.length);
    const line = ta.value.slice(0, at).split('\n').length;
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight);
    ta.scrollTop = Math.max(0, (line - 4) * lineHeight);
    return true;
  }
  return { highlight, diff, find };
})();
