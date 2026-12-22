// Per-session outputs ("artifacts"): files a session produced or mentioned (videos, PDFs,
// images, docs, data), found in its transcript or pinned by hand, served back for viewing.
// Only files listed for a session can be served (no arbitrary file access), and HTML/SVG are
// sandboxed so they cannot reach the dashboard origin (its token lives in localStorage).
const fs = require('fs');
const path = require('path');

const os = require('os');
const pins = require('./artifact-pins');

const IMAGE_EXT = 'png|apng|jpe?g|gif|webp|avif|bmp|ico|svg';
const EXT = `mp4|webm|mov|mkv|avi|m4v|mp3|wav|m4a|pdf|${IMAGE_EXT}|html?|md|txt|log|csv|tsv|json|jsonl|ya?ml|tex|bib|py|ipynb|epub|ods|js|mjs|cjs|ts|tsx|jsx|css|scss|sql|sh|ps1|bat|cmd|c|cpp|h|hpp|cs|csproj|sln|rs|go|java|toml|ini|xml|vue|svelte|ply|glb|gltf|obj|stl|exr|docx|xlsx|pptx|hwpx?|mmd|mermaid|zip|7z|tar|gz|tgz|exe|msi|msix|appx|dmg|pkg|appimage|deb|rpm|apk|ipa|aab|whl|jar|war`;
const BINARY_DELIVERABLE_EXT = /^(exe|msi|msix|appx|dmg|pkg|appimage|deb|rpm|apk|ipa|aab|whl|jar|war|zip|7z|tar|gz|tgz)$/i;
const INTERMEDIATE_EXE_RE = /^(?:apphost|singlefilehost|createdump)\.exe$/i;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|css|[sa]css|sass|less|vue|svelte|py[wi]?|rb|php|java|kt[s]?|swift|go|rs|c|cc|cpp|cxx|h|hh|hpp|cs|csproj|sln|dart|lua|scala|sql|sh|bash|zsh|ps1|bat|cmd|toml|ini|ya?ml)$/i;
const KIND = [
  [/\.(mp4|webm|mov|mkv|avi|m4v)$/i, 'video'], [/\.(mp3|wav|m4a)$/i, 'audio'], [/\.pdf$/i, 'pdf'],
  [new RegExp(`\\.(${IMAGE_EXT})$`, 'i'), 'image'], [/\.html?$/i, 'html'], [/\.md$/i, 'markdown'],
  [/\.(txt|log|csv|tsv|json|jsonl|ya?ml|tex|bib|py)$/i, 'text'],
];
const MIME = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', apng: 'image/apng', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8',
  md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8',
  tsv: 'text/plain; charset=utf-8', json: 'application/json; charset=utf-8', jsonl: 'text/plain; charset=utf-8', yaml: 'text/plain; charset=utf-8',
  yml: 'text/plain; charset=utf-8', tex: 'text/plain; charset=utf-8', bib: 'text/plain; charset=utf-8', py: 'text/plain; charset=utf-8',
};
const kindOf = (p) => (KIND.find(([re]) => re.test(p)) || [null, 'file'])[1];
const REVIEW_ELEMENT_BRIDGE = `<script data-hub-review-element>
if (parent !== window) {
  if (new URLSearchParams(location.search).has('hub_menu')) {
    document.addEventListener('contextmenu', e => {
      if (e.defaultPrevented || e.target.isContentEditable || e.target.closest('input, textarea, select')) return;
      e.preventDefault();
      parent.postMessage({ type: 'hub-preview-menu', x: e.clientX, y: e.clientY }, '*');
    });
    document.addEventListener('pointerdown', () => parent.postMessage({ type: 'hub-preview-dismiss' }, '*'));
  }
  const buildSelector = el => {
    if (!el || el.nodeType !== 1) return '';
    const id = el.id || '';
    if (/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(id) && document.querySelectorAll('#' + id).length === 1) return '#' + id;
    const parts = [];
    for (let cur = el, depth = 0; cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement && depth < 4; cur = cur.parentElement, depth++) {
      let seg = cur.tagName.toLowerCase();
      const cid = cur.id || '';
      if (/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(cid) && document.querySelectorAll('#' + cid).length === 1) {
        parts.unshift('#' + cid);
        break;
      }
      const cls = [...(cur.classList || [])].filter(c => /^[A-Za-z_-][A-Za-z0-9_-]{0,31}$/.test(c)).slice(0, 2);
      if (cls.length) seg += '.' + cls.join('.');
      else if (cur.parentElement) {
        const same = [...cur.parentElement.children].filter(c => c.tagName === cur.tagName);
        if (same.length > 1) seg += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
      }
      parts.unshift(seg);
    }
    return parts.join(' > ').slice(0, 140);
  };
  const inspectElement = el => {
    if (!el || el.nodeType !== 1) return {};
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const styles = {
      display: cs.display,
      fontSize: cs.fontSize,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      padding: cs.padding,
      margin: cs.margin,
      borderRadius: cs.borderRadius,
      size: Math.round(rect.width) + 'x' + Math.round(rect.height) + 'px',
    };
    const text = String(el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    const html = String(el.outerHTML || '').replace(/<script\\b[\\s\\S]*?<\\/script>/gi, '').replace(/\\s+/g, ' ').trim().slice(0, 240);
    return { tag: el.tagName.toLowerCase(), text, html, styles };
  };
  let target, pending = 0;
  const report = () => {
    pending = 0;
    if (!target) return;
    const { element, request, selector, meta } = target;
    const rect = element?.isConnected ? element.getBoundingClientRect() : null;
    const bounds = rect ? [rect.x, rect.y, rect.width, rect.height] : null;
    parent.postMessage({ type: 'hub-review-element', request, selector, bounds, meta }, '*');
  };
  const schedule = () => { if (target && !pending) pending = setTimeout(report, 16); };
  const observer = new ResizeObserver(schedule);
  addEventListener('scroll', schedule, { capture: true, passive: true });
  addEventListener('resize', schedule);
  addEventListener('message', event => {
    const { type, request, x, y } = event.data || {};
    if (event.source !== parent || !Number.isSafeInteger(request)) return;
    if (type === 'hub-review-element-clear' && request === target?.request) {
      target = null;
      observer.disconnect();
      return;
    }
    if (type !== 'hub-review-element-request' || !Number.isFinite(x) || !Number.isFinite(y)
        || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return;
    const element = document.elementFromPoint(x, y);
    const selector = buildSelector(element);
    const meta = inspectElement(element);
    target = { element, request, selector, meta };
    observer.disconnect();
    if (element) observer.observe(element);
    if (pending) clearTimeout(pending);
    report();
  });
}
</script>`;

// ---- Office preview: PowerPoint/Word → PDF (LibreOffice headless, own profile so a user's open
// LibreOffice/PowerPoint is never touched), cached by path+size+mtime in preview-cache/ (G:) ----
const OFFICE = /^(pptx?|ppsx?|odp|docx?|odt|rtf)$/i;
const PREVIEWABLE_KIND = new Set(['video', 'audio', 'pdf', 'image', 'html', 'markdown', 'text']);
const PREVIEW_DIR = path.join(__dirname, 'preview-cache');
const SOFFICE_CANDIDATES = ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'];
let cachedSoffice = null;
function findSoffice() {
  if (cachedSoffice && fs.existsSync(cachedSoffice)) return cachedSoffice;
  cachedSoffice = SOFFICE_CANDIDATES.find((p) => fs.existsSync(p)) || null;
  return cachedSoffice;
}
function previewIssueOf(kind, ext) {
  if (/^(docx|pptx|hwpx?|mmd|mermaid|csv|tsv|xlsx)$/i.test(ext)) return '';
  if (OFFICE.test(ext || '')) return findSoffice() ? '' : 'missing-libreoffice';
  return PREVIEWABLE_KIND.has(kind) ? '' : 'unsupported';
}
let convertChain = Promise.resolve(); // one conversion at a time
function officeToPdf(file) {
  const st = fs.statSync(file);
  const key = require('crypto').createHash('sha1').update(`${file}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 20);
  const out = path.join(PREVIEW_DIR, `${key}.pdf`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  const soffice = findSoffice();
  if (!soffice) return Promise.reject(Object.assign(new Error('LibreOffice가 설치돼 있지 않아 미리보기를 만들 수 없습니다'), { code: 'missing-libreoffice' }));
  const job = convertChain.then(() => new Promise((resolve, reject) => {
    if (fs.existsSync(out)) return resolve(out);
    const work = path.join(PREVIEW_DIR, `job-${key}`);
    fs.mkdirSync(work, { recursive: true });
    const src = path.join(work, `in${path.extname(file)}`); // ASCII name: soffice and odd paths don't mix
    fs.copyFileSync(file, src);
    const profile = 'file:///' + path.join(PREVIEW_DIR, 'lo-profile').replace(/\\/g, '/');
    require('child_process').execFile(soffice, [`-env:UserInstallation=${profile}`, '--headless', '--norestore', '--convert-to', 'pdf', '--outdir', work, src],
      { timeout: 180000, windowsHide: true }, (err) => {
        const pdf = path.join(work, 'in.pdf');
        try {
          if (err || !fs.existsSync(pdf)) throw err || new Error('변환 결과가 없습니다');
          fs.renameSync(pdf, out);
          resolve(out);
        } catch (e) { reject(e); } finally { fs.rmSync(work, { recursive: true, force: true }); }
      });
  }));
  convertChain = job.catch(() => {});
  return job;
}

function serve(req, res, file, focus) {
  // ?preview=pdf on an Office file → its PDF rendering (shown in the outputs viewer)
  if (/[?&]preview=pdf(&|$)/.test(req.url || '') && OFFICE.test(path.extname(file).slice(1))) {
    fs.mkdirSync(PREVIEW_DIR, { recursive: true });
    return officeToPdf(file).then((pdf) => {
      const size = fs.statSync(pdf).size;
      res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store', 'content-length': size,
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(path.basename(file, path.extname(file)) + '.pdf')}` });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(pdf).pipe(res);
    }).catch((e) => {
      const code = e?.code === 'missing-libreoffice' ? 'missing-libreoffice' : 'convert-failed';
      res.writeHead(code === 'missing-libreoffice' ? 503 : 500, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-preview-error': code,
      });
      if (req.method === 'HEAD') return res.end();
      res.end(`미리보기 변환 실패: ${e.message}`);
    });
  }
  let st; try { st = fs.statSync(file); } catch { res.writeHead(404); return res.end('not found'); }
  const ext = path.extname(file).slice(1).toLowerCase();
  const headers = { 'content-type': MIME[ext] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store',
    // ?dl=1 → attachment: browsers and app WebViews save it instead of showing it
    'content-disposition': `${MIME[ext] && !/[?&]dl=1(&|$)/.test(req.url || '') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` };
  headers.etag = `"${st.size}-${st.mtimeMs}-${st.ctimeMs}"`;
  // active content gets an opaque origin: it cannot read the dashboard's storage or call its API
  if (/^(html?|svg)$/.test(ext)) headers['content-security-policy'] = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms';
  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'content-length': st.size });
    return res.end();
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : st.size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : st.size - 1;
    if (start < 0) start = 0;
    if (start >= st.size || end < start) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    end = Math.min(end, st.size - 1);
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  const isDl = /[?&]dl=1(&|$)/.test(req.url || '');
  if (/^html?$/.test(ext) && !isDl && st.size <= 10 * 1024 * 1024) {
    try {
      const bridge = '<script data-hub-link-bridge>(function(){if(window.parent===window)return;var tauri=/[?&]hub_ext=1(&|$)/.test(location.search);function reportScroll(){parent.postMessage({type:"hub-review-scroll",x:scrollX,y:scrollY},"*");}addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.type==="hub-review-scroll-request")reportScroll();});addEventListener("scroll",reportScroll,{passive:true});function send(u){try{window.parent.postMessage({type:"hub-open-external",url:u},"*");}catch(_){}}document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a||a.hasAttribute("download"))return;var raw=(a.getAttribute("href")||"").trim();if(!raw||raw.charAt(0)==="#"||/^javascript:/i.test(raw))return;var u=a.href;if(!/^https?:\\/\\//i.test(u))return;if(tauri){e.preventDefault();send(u);return;}if(!a.target||a.target==="_self"){a.target="_blank";a.rel="noopener noreferrer";}},true);if(tauri){var oo=window.open;window.open=function(u){if(typeof u==="string"&&/^https?:\\/\\//i.test(u)){send(u);return null;}return oo?oo.apply(window,arguments):null;};}})();</script>';
      const html = fs.readFileSync(file, 'utf8');
      const bridges = bridge + REVIEW_ELEMENT_BRIDGE;
      const injected = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${bridges}</body>`) : `${html}\n${bridges}`;
      const buf = Buffer.from(focus ? require('./artifact-review-region').focusSnapshot(html, focus.region, focus.marker) : injected, 'utf8');
      res.writeHead(200, { ...headers, 'content-length': buf.length });
      return res.end(buf);
    } catch {}
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  fs.createReadStream(file).pipe(res);
}

module.exports = function artifacts({ dir, index, terms = null, termSessionId, loadStructuredChat }) {
  const reviews = require('./artifact-reviews').createArtifactReviews(path.join(dir, 'data', 'artifact-reviews'), { list, index, terms, termSessionId, serve });
  const STORE = path.join(dir, 'artifacts-store.json');
  let store = {};
  try { store = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch {}
  const save = () => { try { fs.writeFileSync(STORE + '.tmp', JSON.stringify(store, null, 1)); fs.renameSync(STORE + '.tmp', STORE); } catch {} };
  const entry = (sid) => (store[sid] = store[sid] || { pinned: [], hidden: [] });

  // absolute Windows paths, file:/// URIs, git-bash /g/... paths, relative paths, and bare filenames in cwd
  const reFileUri = new RegExp(`file:\\/\\/\\/([A-Za-z]:[\\\\/][^"'<>|\\r\\n\\)]+?\\.(?:${EXT}))`, 'gi');
  const reAbs = new RegExp(`(?:[A-Za-z]:[\\\\/])[^\\s"'\`<>|*?()\\[\\]{}]+?\\.(?:${EXT})\\b`, 'gi');
  const reTick = new RegExp(`\`([A-Za-z]:[\\\\/][^\`\\n]+?\\.(?:${EXT}))\``, 'gi');
  const reBash = new RegExp(`(?:^|[\\s'"\`(])(/[a-z]/[^\\s"'\`<>|*?()]+?\\.(?:${EXT}))\\b`, 'gi');
  const reRel = new RegExp(`(?:^|[\\s'"\`(])([^\\s"'\`<>|*?()\\[\\]{}]+?[\\\\/][^\\s"'\`<>|*?()\\[\\]{}]+?\\.(?:${EXT}))\\b`, 'gi');
  const reBare = new RegExp(`(?:^|[\\s'"\`(\\[])([\\w.\\uAC00-\\uD7A3-]+\\.(?:${EXT}))(?=[\\s'"\`),.:;\\]]|$)`, 'gi');
  const extRe = new RegExp(`\\.(?:${EXT})$`, 'i');

  function candidates(text, cwd) {
    const out = new Set();
    const s = String(text || '');
    for (const m of s.matchAll(reFileUri)) {
      try { out.add(decodeURIComponent(m[1])); } catch { out.add(m[1]); }
    }
    for (const m of s.matchAll(reTick)) out.add(m[1]);
    for (const m of s.matchAll(reAbs)) out.add(m[0]);
    for (const m of s.matchAll(reBash)) out.add(m[1].replace(/^\/([a-z])\//i, (x, d) => `${d.toUpperCase()}:\\`));
    if (cwd) {
      for (const m of s.matchAll(reRel)) if (!/^[A-Za-z]:/.test(m[1])) out.add(path.join(cwd, m[1]));
      for (const m of s.matchAll(reBare)) out.add(path.join(cwd, m[1]));
    }
    return [...out].map((p) => path.normalize(p.replace(/[.,;:]+$/, '')));
  }

  function scanAgyBrainFiles(sid) {
    if (!sid || !/^[0-9a-f-]{16,}$/i.test(sid)) return [];
    const found = [];
    for (const name of ['antigravity-cli', 'antigravity', 'antigravity-ide']) {
      const root = path.join(os.homedir(), '.gemini', name, 'brain', sid);
      if (!fs.existsSync(root)) continue;
      let ents; try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        if (e.name.startsWith('.') || e.name === 'scratch') continue;
        const full = path.join(root, e.name);
        if (e.isFile() && extRe.test(e.name) && !/\.metadata\.json$/i.test(e.name)) found.push(full);
      }
    }
    return found;
  }

  const SKIP_DIRS = new Set(['node_modules', '.git', '.hub-worktrees', '__pycache__', '.venv', 'venv', 'obj', '.next', '.cache', 'preview-cache', 'agy-logs', 'project-prompts']);
  async function scanWorkspaceModifiedFiles(cwd, sinceMs, untilMs = Infinity) {
    if (!cwd || !sinceMs || sinceMs < Date.now() - 7 * 86400e3) return [];
    if (path.resolve(cwd) === path.resolve(os.homedir())) return [];
    try { if (!(await fs.promises.stat(cwd)).isDirectory()) return []; } catch { return []; }
    const out = [];
    const threshold = sinceMs - 5000;
    const upperBound = Number.isFinite(untilMs) ? untilMs + 30_000 : Infinity;
    const queue = [{ dir: cwd, depth: 0 }];
    let visited = 0;
    while (queue.length && out.length < 80 && visited < 400) {
      const { dir: cur, depth } = queue.shift();
      let ents; try { ents = await fs.promises.readdir(cur, { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        visited++;
        if (visited > 400 || out.length >= 80) break;
        if (e.name.startsWith('.')) continue;
        const full = path.join(cur, e.name);
        if (e.isDirectory()) {
          if (depth < 3 && !SKIP_DIRS.has(e.name)) queue.push({ dir: full, depth: depth + 1 });
        } else if (e.isFile() && extRe.test(e.name) && !INTERMEDIATE_EXE_RE.test(e.name)) {
          try {
            const st = await fs.promises.stat(full);
            if (st.mtimeMs >= threshold && st.mtimeMs <= upperBound) out.push(full);
          } catch {}
        }
      }
    }
    return out;
  }

  const extracted = new WeakMap();
  function messageCandidates(m, cwd) {
    const old = extracted.get(m);
    if (old && old.cwd === cwd && old.text === m.text) return old.paths;
    const paths = candidates(m.text, cwd);
    if (typeof m === 'object') extracted.set(m, { cwd, text: m.text, paths });
    return paths;
  }

  function siblingClaimedPaths(effCwd, currentSid) {
    const claimed = new Set();
    if (!effCwd) return claimed;
    const normCwd = path.resolve(effCwd).toLowerCase();
    const docsIter = index?.docs instanceof Map ? index.docs.values() : (typeof index?.values === 'function' ? index.values() : []);
    const cutoff = Date.now() - 7 * 86400e3;
    const siblings = [];
    for (const doc of docsIter) {
      if (!doc || doc.sessionId === currentSid || !doc.cwd) continue;
      if (path.resolve(doc.cwd).toLowerCase() !== normCwd) continue;
      if ((doc.mtime || 0) < cutoff) continue;
      siblings.push(doc);
    }
    siblings.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    for (const doc of siblings.slice(0, 25)) {
      for (const m of doc.msgs || []) {
        for (const p of messageCandidates(m, doc.cwd)) claimed.add(p.toLowerCase());
      }
      for (const x of store[doc.sessionId]?.pinned || []) claimed.add(x.path.toLowerCase());
    }
    return claimed;
  }

  const cache = new Map(); // cacheKey -> { at, size, items }
  function artifactKey(sid, termId) {
    const term = termId ? terms?.get(String(termId)) : null;
    sid ||= term && termSessionId?.(term);
    if (!sid) {
      if (!termId) return '';
      const legacy = `term:${termId}`;
      const startedAt = term?.meta?.spawnedAt;
      if (!startedAt) return legacy;
      const key = `${legacy}:${startedAt}`;
      if (!store[key] && store[legacy]) {
        const pinned = store[legacy].pinned.filter(x => x.addedAt >= startedAt);
        if (pinned.length) entry(key).pinned = pinned;
      }
      return key;
    }
    for (const key of Object.keys(store)) {
      const match = /^term:(\d+):(\d+)$/.exec(key);
      if (!match) continue;
      const owner = terms?.get(match[1]);
      if (String(owner?.meta?.spawnedAt) !== match[2] || termSessionId?.(owner) !== sid) continue;
      const saved = entry(sid);
      const hidden = new Set(saved.hidden.map(p => p.toLowerCase()));
      const pinned = new Set(saved.pinned.map(x => x.path.toLowerCase()));
      saved.pinned.push(...store[key].pinned.filter(x => !pinned.has(x.path.toLowerCase()) && !hidden.has(x.path.toLowerCase())));
      saved.hidden.push(...store[key].hidden.filter(p => !pinned.has(p.toLowerCase()) && !hidden.has(p.toLowerCase())));
      delete store[key];
      cache.delete(sid);
      save();
    }
    return sid;
  }
  async function list(sid, opts = {}) {
    const termId = opts.termId ? String(opts.termId) : '';
    const liveTerm = termId && terms ? terms.get(termId) : null;
    if (!sid && !liveTerm) return [];
    sid ||= liveTerm && termSessionId?.(liveTerm);
    const d = sid ? index.get(sid) : null;
    if (d) await index.updateFile(d.file);
    const local = !d && sid ? loadStructuredChat?.(sid) : null;
    const effCwd = opts.cwd || d?.cwd || liveTerm?.cwd || '';
    const messageTime = ts => typeof ts === 'number' ? ts : Date.parse(ts || '') || 0;
    const firstMsgTs = messageTime(d?.msgs?.[0]?.ts);
    const lastMsgTs = messageTime(d?.msgs?.at(-1)?.ts);
    const sinceMs = Number(opts.since) || Number(liveTerm?.meta?.spawnedAt) || (Number.isFinite(firstMsgTs) ? firstMsgTs : 0);
    const isLive = Boolean(liveTerm && liveTerm.exited === null);
    const untilMs = isLive ? Infinity : Math.max(Number.isFinite(lastMsgTs) ? lastMsgTs : 0, Number(d?.mtime) || 0) || Infinity;
    const storeKey = artifactKey(sid, termId);
    const e = entry(storeKey);
    const c = cache.get(storeKey);
    const dOffset = d ? d.offset : local?.messages.length || 0;
    const hasSoffice = !!findSoffice();
    if (!opts.fresh && c && c.size === dOffset && Date.now() - c.at < 8_000 && c.pinnedN === e.pinned.length && c.hiddenN === e.hidden.length && c.hasSoffice === hasSoffice) {
      if (opts.missing) opts.missing.push(...c.missing);
      return c.items;
    }

    const seen = new Map();
    const { linkedOutputs, validOutput } = require('./artifact-links');
    if (d?.msgs) {
      d.msgs.forEach((m, i) => {
        const paths = messageCandidates(m, effCwd);
        const mentioned = new Set(paths.map(file => file.toLowerCase()));
        const referenceOnly = paths.length > 0 && (m.role !== 'assistant' ||
          String(m.text || '').split('\n').every(line => {
            const value = line.replace(/^\s*(?:[-*]\s+)?(?:`|")?|[`"]?\s*$/g, '').trim();
            return !value || /^(?:파일|프로그램|실행 파일|트레이)?\s*(?:경로|위치|path\b|location\b)\s*[:：]?/i.test(value)
              || mentioned.has(path.resolve(effCwd || '.', value).toLowerCase());
          }));
        for (const p of paths) {
          const k = p.toLowerCase();
          const prior = seen.get(k);
          if (!prior || (prior.referenceOnly && !referenceOnly)) {
            seen.set(k, { path: p, source: 'auto', msg: i, role: m.role, referenceOnly });
          }
        }
        if (m.role === 'assistant' && typeof m.text === 'string' && m.text.includes('](')) {
          for (const file of linkedOutputs(m.text, effCwd)) {
            const key = file.toLowerCase();
            const entry = seen.get(key);
            if (entry) { entry.linked = true; entry.referenceOnly = false; }
            else seen.set(key, { path: file, source: 'auto', msg: i, role: m.role, linked: true, checkLink: true });
          }
        }
      });
    }
    if (local?.agent === 'local') {
      local.messages.forEach((message, msg) => {
        for (const result of message.fileResults || []) {
          const match = result.ok && /^(?:wrote|edited) (.+?) \(\d+ (?:chars|replacements?)\)/.exec(result.text);
          if (!match) continue;
          let file;
          try { file = fs.realpathSync(path.resolve(local.cwd, match[1])); } catch { continue; }
          const relative = path.relative(local.cwd, file);
          if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue;
          seen.set(file.toLowerCase(), { path: file, source: 'auto', msg, role: 'assistant' });
        }
      });
    }
    for (const bp of scanAgyBrainFiles(sid)) {
      const k = bp.toLowerCase();
      if (!seen.has(k)) seen.set(k, { path: bp, source: 'auto', msg: null, role: 'assistant' });
    }
    let siblingClaimed;
    for (const wp of await scanWorkspaceModifiedFiles(effCwd, sinceMs, untilMs)) {
      const k = wp.toLowerCase();
      if (seen.has(k)) continue;
      siblingClaimed ??= siblingClaimedPaths(effCwd, sid);
      if (!siblingClaimed.has(k)) seen.set(k, { path: wp, source: 'workspace', msg: null, role: 'assistant' });
    }
    for (const x of e.pinned) seen.set(x.path.toLowerCase(), { path: x.path, pinId:pins.pinId(storeKey,x), source: 'pinned', title: x.title, msg: null, addedAt: x.addedAt });
    const hidden = new Set(e.hidden.map((h) => h.toLowerCase()));
    const items = [], missing = [];
    const visible = [];
    for (const [k, it] of seen) {
      if (hidden.has(k)) continue;
      if (/[\\/]\.(?:claude|codex)[\\/]/i.test(it.path)) continue;
      if (/[\\/]data[\\/]project-prompts[\\/]/i.test(it.path)) continue;
      visible.push(it);
    }
    // Bound concurrent disk reads and preserve message order for missing files.
    const stats = [];
    for (let i = 0; i < visible.length; i += 8) {
      stats.push(...await Promise.all(visible.slice(i, i + 8).map(it =>
        fs.promises.stat(it.path).catch(() => null))));
    }
    for (const [i, it] of visible.entries()) {
      const st = stats[i];
      if (it.checkLink) {
        if (!await validOutput(it.path, st, sinceMs, untilMs, extRe)) continue;
        delete it.checkLink;
      }
      const stamp = it.msg != null ? (d?.msgs?.[it.msg] || local?.messages?.[it.msg])?.ts : null;
      const linkedAt = it.addedAt || (typeof stamp === 'number' ? stamp : Date.parse(stamp)) || undefined;
      if (!st?.isFile()) {
        if (it.source === 'pinned' || (it.msg != null && missing.length < 100)) missing.push({ ...it, name: path.basename(it.path), linkedAt });
        continue;
      }
      const kind = kindOf(it.path), ext = path.extname(it.path).slice(1).toLowerCase();
      // "main" = human-facing results (media/docs/html/office/3d/deliverables); code/logs/data live under "all files"
      const main = !it.referenceOnly && (it.source === 'pinned' || (it.linked === true && !CODE_FILE.test(it.path)) || ['video', 'audio', 'pdf', 'image', 'html'].includes(kind)
        || /^(docx|xlsx|pptx|hwpx?|mmd|mermaid|ply|glb|gltf|obj|stl)$/i.test(ext)
        || BINARY_DELIVERABLE_EXT.test(ext)
        || (kind === 'markdown' && !/^(CLAUDE|JOURNAL|INBOX|DECISIONS|FAILED|QUESTIONS|MEMORY|README|AGENTS|ENVIRONMENT)\.md$/i.test(path.basename(it.path))));
      const previewIssue = previewIssueOf(kind, ext);
      items.push({ ...it, name: path.basename(it.path), ext, kind, main, linkedAt, createdAt: st.birthtimeMs || undefined, size: st.size, mtime: st.mtimeMs, ...(previewIssue ? { previewIssue } : {}) });
    }
    items.sort((a, b) => (b.source === 'pinned') - (a.source === 'pinned') || b.mtime - a.mtime);
    if (opts.missing) opts.missing.push(...missing);
    const listed=items.filter((it,i)=>i<300 || it.linked || it.source==='pinned');
    cache.set(storeKey, { at: Date.now(), size: dOffset, missing, items:listed, pinnedN: e.pinned.length, hiddenN: e.hidden.length, hasSoffice });
    return listed;
  }

  async function handle(p, url, req, res, body, send) {
    if (p === '/api/artifact-reviews') return reviews(url, req, res, body, send);
    if (p === '/api/artifacts') {
      const sid = url.searchParams.get('session') || '';
      const termId = url.searchParams.get('term') || '';
      const details = url.searchParams.get('details') === '1';
      const missing = details ? [] : null;
      const items = await list(sid, { termId, missing, fresh: details && url.searchParams.get('fresh') === '1' });
      return send(200, { session: sid, items, ...(details ? { missing } : {}) });
    }
    if ((p === '/api/artifacts/add' || p === '/api/artifacts/check') && req.method === 'POST') {
      const b = await body();
      if ((!b.session && !b.term) || typeof b.path !== 'string' || !b.path.trim()) return send(400, { error: 'session and path required' });
      const file = path.normalize(b.path.trim().replace(/^"|"$/g, '').replace(/^\/([a-z])\//i, (x, d) => `${d.toUpperCase()}:\\`));
      if (p === '/api/artifacts/check' && !path.isAbsolute(file)) return send(400, { error: '파일의 절대 경로를 입력하세요.' });
      if (/[\\/]\.(?:claude|codex)[\\/]|[\\/]data[\\/]project-prompts[\\/]/i.test(file)) return send(400, { error: '산출물로 사용할 수 없는 경로입니다.' });
      let stat;
      try { stat = await fs.promises.stat(file); } catch {}
      if (!stat?.isFile()) return send(400, { error: '파일을 찾을 수 없음: ' + file });
      if (p === '/api/artifacts/check') return send(200, { ok: true, name: path.basename(file), path: file, size: stat.size });
      const key = artifactKey(b.session, b.term);
      const e = entry(key);
      if (b.replacePin !== undefined) {
        const old=e.pinned.find(pin=>pins.pinId(key,pin)===b.replacePin);
        if (!path.isAbsolute(file) || !old || !pins.visible(e,old) || await pins.status(old.path)!=='missing'
            || store[key]!==e || !e.pinned.includes(old) || !pins.visible(e,old)) {
          return send(409,{error:'기존 파일 상태가 바뀌었습니다. 새로고침 후 확인하세요.'});
        }
        if (e.pinned.some(pin=>pin.path.toLowerCase()===file.toLowerCase())) return send(409,{error:'이미 고정된 파일입니다.'});
        const linked={...old,path:file,title:b.title||old.title};
        const updated={...e,pinned:e.pinned.map(pin=>pin===old?linked:pin),
          hidden:e.hidden.filter(h=>h.toLowerCase()!==file.toLowerCase())};
        try { require('./vault-formats').writeJsonAtomic(STORE,{...store,[key]:updated}); }
        catch { return send(500,{error:'산출물 연결을 저장하지 못했습니다.'}); }
        store[key]=updated;
        cache.delete(key);
        return send(200,{ok:true,path:file,pinId:pins.pinId(key,linked)});
      }
      e.pinned = e.pinned.filter((x) => x.path.toLowerCase() !== file.toLowerCase());
      e.pinned.unshift({ path: file, title: b.title || null, addedAt: Date.now() });
      e.hidden = e.hidden.filter((h) => h.toLowerCase() !== file.toLowerCase());
      save();
      cache.delete(key);
      return send(200, { ok: true, path: file });
    }
    if (p === '/api/artifacts/hide' && req.method === 'POST') {
      const b = await body();
      const key = artifactKey(b.session, b.term);
      if (!key || !b.path) return send(400, { error: 'session and path required' });
      const e = entry(key);
      e.pinned = e.pinned.filter((x) => x.path.toLowerCase() !== String(b.path).toLowerCase());
      if (!e.hidden.some((h) => h.toLowerCase() === String(b.path).toLowerCase())) e.hidden.push(b.path);
      save();
      cache.delete(key);
      return send(200, { ok: true });
    }
    if (p === '/api/artifacts/open-native' && req.method === 'POST') {
      const b = await body();
      const sid = String(b.session || '');
      const termId = String(b.term || '');
      const want = String(b.path || '').toLowerCase();
      if (!want) return send(400, { error: 'path required' });
      const it = (sid || termId) ? (await list(sid, { termId })).find((x) => x.path.toLowerCase() === want) : null;
      const target = it?.path || '';
      if (!target) return send(403, { error: '이 세션의 산출물로 등록된 파일만 열 수 있습니다' });
      try { if (!fs.statSync(target).isFile()) throw new Error('not a file'); } catch { return send(404, { error: '파일을 찾을 수 없습니다' }); }
      const { spawn } = require('child_process');
      if (process.platform === 'win32') spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
      else if (process.platform === 'darwin') spawn('open', [target], { detached: true, stdio: 'ignore' }).unref();
      else spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
      return send(200, { ok: true, path: target });
    }
    if (p === '/api/artifact-file') {
      const sid = url.searchParams.get('session') || '', termId = url.searchParams.get('term') || '', want = String(url.searchParams.get('path') || '').toLowerCase();
      const it = (await list(sid, { termId })).find((x) => x.path.toLowerCase() === want);
      if (!it) return send(403, { error: '이 세션의 산출물로 등록된 파일만 열 수 있습니다' });
      // a file the user downloads is one they want to keep: pin it (cleanup tools leave pinned outputs alone)
      const pinKey = sid || (termId ? `term:${termId}` : '');
      if (pinKey && /[?&]dl=1(&|$)/.test(req.url || '') && it.source !== 'pinned') {
        const e = entry(pinKey);
        if (!e.pinned.some((x) => x.path.toLowerCase() === it.path.toLowerCase())) {
          e.pinned.unshift({ path: it.path, title: it.title || null, addedAt: Date.now(), via: 'download' });
          save(); cache.delete(pinKey);
        }
      }
      return serve(req, res, it.path);
    }
    return false;
  }
  function pinFile(sid, rawPath, title = null, termId = '') {
    sid = artifactKey(sid, termId);
    if (!sid || !rawPath) return false;
    const file = path.normalize(String(rawPath).replace(/^"|"$/g, '').replace(/^\/([a-z])\//i, (x, d) => `${d.toUpperCase()}:\\`));
    try { if (!fs.statSync(file).isFile()) return false; } catch { return false; }
    const e = entry(sid);
    e.pinned = e.pinned.filter((x) => x.path.toLowerCase() !== file.toLowerCase());
    e.pinned.unshift({ path: file, title, addedAt: Date.now() });
    e.hidden = e.hidden.filter((h) => h.toLowerCase() !== file.toLowerCase());
    save();
    cache.delete(sid);
    return file;
  }

  // The summary never scans user folders or sends absolute file paths.
  function pinned() {
    return Object.entries(store).flatMap(([id, item]) => id.startsWith('term:') ? [] :
      (item.pinned || []).filter(p => pins.visible(item,p))
        .map(p => ({ id, pinId:pins.pinId(id,p), title:path.basename(p.path), at:p.addedAt })));
  }
  return { list, handle, pinFile, pinned, inspectPins:rows=>pins.inspect(store,rows) };
};
module.exports.serve = serve;
module.exports.kindOf = kindOf;

// UI capability only. Never use this to grant a session or disclose the Hub token.
module.exports.onHostDevice = function onHostDevice(req) {
  const { headers, socket } = req;
  if (['forwarded','x-forwarded-for','x-forwarded-host','x-real-ip','cf-connecting-ip',
       'tailscale-user-login','x-hub-relay-internal'].some(key => key in headers)) return false;
  const address = value => (value || '').toLowerCase().replace(/^::ffff:/, '');
  const peer = address(socket.remoteAddress);
  if (!peer || peer !== address(socket.localAddress)) return false;
  if (peer === '127.0.0.1' || peer === '::1') return require('./schedule-api-input').localAccess(req);
  return true;
};
