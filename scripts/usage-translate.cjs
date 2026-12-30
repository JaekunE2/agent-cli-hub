'use strict';
const fs=require('fs'),path=require('path');
const ROOT = path.resolve(__dirname, '..'); // repo root: hub/, ai-usage/, research-harness/
const HANGUL = /[가-힣]/;

let dict = null;
function dictionary() {
  if (dict) return dict;
  try { dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'hub', 'i18n', 'en.json'), 'utf8')); } catch { dict = {}; }
  return dict;
}

// ---------- text pieces ----------
// A "piece" is a run of Korean-containing text between HTML tags / line breaks, or an HTML attribute value.
const PIECE = /[^<>\n]*[가-힣][^<>\n]*/g;
// whole tags, plus a tag cut by a ${...} expression: its end at the start of a run, its start at the end
const TAG = /<[^<>]*>|^[^<>]*>|<[^<>]*$/g;
function* pieces(text) {
  for (const tag of text.match(TAG) || []) {
    for (const m of tag.matchAll(/=\s*"([^"]*[가-힣][^"]*)"/g)) yield m[1].trim();
  }
  const outside = text.replace(TAG, '\n').replace(/\\n/g, '\n');
  for (const m of outside.match(PIECE) || []) { const t = m.trim(); if (t) yield t; }
}
/** translate the pieces of one text run; quote = the delimiter of the JS string it sits in (to escape) */
function translateText(text, quote = '') {
  if (!HANGUL.test(text)) return text;
  const d = dictionary();
  const esc = (s, inAttr) => {
    let r = s;
    if (inAttr) r = r.replace(/"/g, '&quot;');
    // escape the string's own delimiter, unless the translation already carries it escaped (like the source)
    const escq = (s2, q) => s2.replace(new RegExp(`(^|[^\\\\])${q === '$' ? '\\$\\{' : q}`, 'g'), (m, pre) => `${pre}\\${q === '$' ? '${' : q}`);
    if (quote === "'") r = escq(r, "'");
    else if (quote === '"') r = escq(r, '"');
    else if (quote === '`') r = escq(escq(r, '`'), '$');
    return r;
  };
  const one = (m, inAttr) => {
    const t = m.trim();
    const tr = d[t]; // "" is a real translation (Korean counters like 개 / 건 have no English word)
    return typeof tr === 'string' ? m.replace(t, () => esc(tr, inAttr)) : m;
  };
  // attribute values inside tags, then the text between tags (split on \n escapes as well)
  // tags (and cut tags) are set aside first so their text is only touched through attribute values
  const tags = [];
  let out = text.replace(TAG, (tag) => { tags.push(tag.replace(/(=\s*")([^"]*[가-힣][^"]*)(")/g, (_, a, v, b) => a + one(v, true) + b)); return `\u0001${tags.length - 1}\u0002`; });
  out = out.split(/(\u0001\d+\u0002)/).map((seg) => (/^\u0001\d+\u0002$/.test(seg) ? seg
    : seg.split('\\n').map((part) => part.replace(PIECE, (m) => one(m, false))).join('\\n'))).join('');
  return out.replace(/\u0001(\d+)\u0002/g, (_, k) => tags[Number(k)]);
}

// ---------- a small JS tokenizer: only string / template text is visited ----------
// visit(text, quote) returns the replacement for each string/template text run.
function mapStrings(src, visit) {
  let out = '', i = 0, n = src.length;
  const stack = []; // template nesting: for each open `${`, the brace depth at which it closes
  let braces = 0, prevSig = '';
  const regexOk = () => !prevSig || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prevSig) || /\b(return|typeof|case|do|else|in|of|void|yield|await)$/.test(prevSig);
  const readTemplate = () => { // at the char after ` (or after } closing a ${ })
    let start = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { out += visit(src.slice(start, i), '`') + '`'; i++; prevSig = '`'; return 'end'; }
      if (c === '$' && src[i + 1] === '{') { out += visit(src.slice(start, i), '`') + '${'; i += 2; stack.push(braces); braces++; prevSig = '{'; return 'expr'; }
      i++;
    }
    out += visit(src.slice(start), '`');
    return 'end';
  };
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    // comments
    if (c === '/' && c2 === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? n : j; out += src.slice(i, e); i = e; continue; }
    if (c === '/' && c2 === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += src.slice(i, e); i = e; continue; }
    // strings
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; j++; }
      out += c + visit(src.slice(i + 1, j), c) + (src[j] || ''); i = j + 1; prevSig = c; continue;
    }
    if (c === '`') { out += '`'; i++; readTemplate(); continue; }
    // regex literal: copied as is
    if (c === '/' && regexOk()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break;
        j++;
      }
      if (src[j] === '/') { j++; while (/[a-z]/i.test(src[j] || '')) j++; out += src.slice(i, j); i = j; prevSig = '/'; continue; }
    }
    if (c === '{') braces++;
    if (c === '}') {
      braces--;
      if (stack.length && braces === stack[stack.length - 1]) { stack.pop(); out += '}'; i++; readTemplate(); continue; }
    }
    out += c; i++;
    if (!/\s/.test(c)) prevSig = /[\w$]/.test(c) ? (prevSig && /[\w$]$/.test(prevSig) ? prevSig + c : c) : c;
    if (prevSig.length > 12) prevSig = prevSig.slice(-12);
  }
  return out;
}

const translateJs = (src) => mapStrings(src, (t, q) => translateText(t, q));
const translateHtml = (src) => {
  // inline <script> blocks are JS; the rest is markup. <html lang> tells the page scripts which locale to format dates in.
  return src.replace(/<html lang="ko"/i, '<html lang="en"').split(/(<script\b[^>]*>[\s\S]*?<\/script>)/i).map((part, k) => {
    if (k % 2) { const m = /^(<script\b[^>]*>)([\s\S]*?)(<\/script>)$/i.exec(part); return m[1] + translateJs(m[2]) + m[3]; }
    return translateText(part, '');
  }).join('');
};

module.exports={translateHtml,translateJs,translateText};
