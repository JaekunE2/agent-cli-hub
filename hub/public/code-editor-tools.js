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

  function diff(old, current, location) {
    const a = old.replace(/\r\n/g, '\n').split('\n');
    const b = current.replace(/\r\n/g, '\n').split('\n');
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    if (location) location.line = start + 1;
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

  function edit(ta, start, end, value) {
    ta.focus({preventScroll:true});
    ta.setSelectionRange(start,end);
    // Keep the edit on the browser's undo stack when supported.
    if (document.activeElement===ta && document.execCommand?.('insertText',false,value)) return;
    ta.setRangeText(value,start,end,'end');
    ta.dispatchEvent(new Event('input',{bubbles:true}));
  }

  function indent(ta, remove) {
    const {value,selectionStart:a,selectionEnd:b,selectionDirection,scrollTop}=ta;
    const start=a ? value.lastIndexOf('\n',a-1)+1 : 0;
    // Ending at column one does not select the next line.
    const edge=b>a && value[b-1]==='\n' ? b-1 : b;
    const next=value.indexOf('\n',edge);
    const end=next<0 ? value.length : next;
    const block=value.slice(start,end);
    const changed=remove ? block.replace(/^(?:\t| {1,2})/gm,'') : block.replace(/^/gm,'  ');
    if (changed===block) return;
    const first=remove ? -(block.match(/^(?:\t| {1,2})/)?.[0].length || 0) : 2;
    const left=a===start && a<b ? start : Math.max(start,a+first);
    const right=Math.max(start+changed.lastIndexOf('\n')+1,b+changed.length-block.length);
    edit(ta,start,end,changed);
    ta.setSelectionRange(left,right,selectionDirection);
    ta.scrollTop=scrollTop;
  }

  function find(ta, query, { replace, backwards = false } = {}) {
    if (!query) return false;
    if (typeof replace === 'string' && ta.value.slice(ta.selectionStart, ta.selectionEnd) === query) {
      edit(ta, ta.selectionStart, ta.selectionEnd, replace);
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
  function symbolAt(ta) {
    const {value,selectionStart:a,selectionEnd:b}=ta;
    if (b-a>128) return '';
    const name=a!==b ? value.slice(a,b).trim() :
      (value.slice(Math.max(0,a-129),a).match(/[$\p{ID_Continue}]+$/u)?.[0]||'')+
      (value.slice(a,a+129).match(/^[$\p{ID_Continue}]+/u)?.[0]||'');
    return /^[$_\p{ID_Start}][$\p{ID_Continue}]{0,127}$/u.test(name) ? name : '';
  }

  // Candidate locations only. Match identifier boundaries and ignore obvious comment lines.
  function symbolHits(rows,name,definitions) {
    if (!/^[$_\p{ID_Start}][$\p{ID_Continue}]{0,127}$/u.test(name)) return [];
    const word=name.replaceAll('$','\\$');
    const use=new RegExp('(^|[^$\\p{ID_Continue}])'+word+'(?![$\\p{ID_Continue}])','u');
    const def=new RegExp('\\b(?:(?:function|class|const|let|var|enum|type|interface|struct|def|fn|func|trait|record|namespace)\\s+|function\\s*\\*\\s*|func\\s*\\([^)]*\\)\\s*)'+word+
      '(?![$\\p{ID_Continue}])|^\\s*'+word+'\\s*(?:=(?!=|>)|:\\s*(?:function|\\())|(?:^|\\s)'+word+'\\s*(?:<[^<>;]+>\\s*)?\\([^)]*\\)\\s*(?::[^;{}=]+)?\\{','u');
    return rows.filter(({text})=>{
      if (!use.test(text) || /^\s*(?:\/\/|#|\/\*|\*)/.test(text)) return false;
      return !definitions || def.test(text);
    });
  }

  function errorLocations(log,root) {
    if (!root || !log) return [];
    const matches=[], seen=new Set();
    const dir=root.replaceAll('\\','/').replace(/\/?$/,'/');
    for(let row of log.slice(0,64000).split(/\r?\n/)) {
      if (row.length>1200) continue;
      row=row.replace(/\x1b\[[\d;]*m/g,'').trim().replace(/^-->\s+/,'')
        .replace(/^at\s+(?:async\s+)?(?:[^()]*\()?/,'');
      const hit=/^File "([^"]+)", line (\d+)/.exec(row) ||
        /^(.+?\.[a-z0-9]+)\((\d+)(?:,(\d+))?(?:,\d+,\d+)?\)(?:$|[\s:])/i.exec(row) ||
        /^(.+?\.[a-zA-Z0-9]+):(\d+)(?::(\d+))?(?:$|[\s:)])/.exec(row);
      if (!hit) continue;
      let file=hit[1].replaceAll('\\','/').replace(/^\.\//,'');
      if (/^file:/i.test(file)) {
        // Decode local stack frames only. Check the decoded path against the workspace below.
        if (!/^file:\/\/\/(?!\/)/i.test(file) || /%(?:2f|5c)|[?#]/i.test(file)) continue;
        try { file=decodeURIComponent(file.slice(7)).replace(/^\/(?=[a-z]:\/)/i,''); }
        catch { continue; }
      }
      const line=Number(hit[2]), column=Number(hit[3])||0;
      if (/^[a-z]:\//i.test(dir) ? file.toLowerCase().startsWith(dir.toLowerCase()) : file.startsWith(dir))
        file=file.slice(dir.length);
      if (!line || !Number.isSafeInteger(line) || !Number.isSafeInteger(column) ||
          /[:\x00-\x1f<>|?*"]/.test(file) || file.split('/').some(s=>!s || s==='.' || s==='..' || /^\.git$/i.test(s))) continue;
      const id=(/^[a-z]:\//i.test(dir)?file.toLowerCase():file)+':'+line+':'+column;
      if (seen.has(id)) continue;
      seen.add(id);
      matches.push({file,line,column});
      if (matches.length===20) break;
    }
    return matches;
  }
  return { highlight, diff, find, indent, symbolAt, symbolHits, errorLocations };
})();
