// ---------- files → paths (drag & drop / paste), like Windows Terminal ----------
// Browsers hide a dropped file's real path, so first ask the server to find the
// original on disk (name + size + mtime); if that fails (e.g. a clipboard
// screenshot), upload a copy into hub\uploads and use that path.
const IS_MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
// opened from another device (Tailscale): hide buttons that act on this PC's desktop (open folder, ...)
const IS_REMOTE = !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(location.hostname);
if (IS_REMOTE) document.body.classList.add('remote');
const IMAGE_EXT_RE = /\.(?:png|apng|jpe?g|gif|webp|avif|bmp|ico|svg)$/i;
const sessionReferenceName = path => /(?:^|[\\/])(session-ref-[a-f0-9]{24}\.md)$/i.exec(path || '')?.[1] || '';
const referenceTitles = new Map();
function hydrateSessionReferenceLinks(host) {
  for (const link of host.querySelectorAll('[data-session-ref], [data-open-reference-session]')) {
    if (link.dataset.referenceLoaded) continue;
    link.dataset.referenceLoaded = '1';
    const key = link.dataset.sessionRef ? 'name=' + encodeURIComponent(link.dataset.sessionRef)
      : 'id=' + encodeURIComponent(link.dataset.openReferenceSession);
    if (!referenceTitles.has(key)) {
      if (referenceTitles.size >= 128) referenceTitles.clear();
      referenceTitles.set(key, api('/api/session/reference?meta=1&' + key, { requireOk: true }).catch(() => {
        referenceTitles.delete(key);
        return null;
      }));
    }
    void referenceTitles.get(key).then(result => {
      if (!link.isConnected || !result?.title) return;
      (link.querySelector('.art-chip-name') || link).textContent = result.title;
      link.title = result.title;
    });
  }
}
const failedAttachmentHint = '실패한 첨부를 다시 시도하거나 제거한 뒤 보내세요.';
function createAttachmentStrip(stripEl, cwd, onChange, { toPath = fileToPath, pathThumbnail } = {}) {
  let items = [];
  let seq = 0;
  function updateMeter(meter, percent) {
    meter.style.setProperty('--uploaded', percent + '%');
    meter.setAttribute('aria-valuenow', String(percent));
    const label = percent === 100 ? '확인 중' : percent + '%';
    meter.setAttribute('aria-label', '파일 전송 ' + label);
    meter.lastChild.textContent = label;
  }

  const paint = () => {
    onChange?.(items.some(item => item.path && !item.failed && !item.loading), items.some(item => item.loading), items.some(item => item.failed));
    if (!stripEl) return;
    if (!items.length) {
      stripEl.hidden = true;
      stripEl.replaceChildren();
      return;
    }
    stripEl.hidden = false;
    const readyIds = new Set([...stripEl.querySelectorAll('[data-att-ready]')].map(chip => Number(chip.dataset.attReady)));
    stripEl.innerHTML = items.map((it) => {
      const ready = it.path && !it.loading && !it.failed;
      const reference = ready && !it.isDir && sessionReferenceName(it.path);
      const visual = it.thumbUrl
        ? `<img class="att-thumb" src="${esc(it.thumbUrl)}" alt="">`
        : it.isDir
          ? `<span class="att-chip-ext dir">${ICO.folder || ''} FOLDER</span>`
          : reference ? ICO.chat : `<span class="att-chip-ext">${esc(it.ext.slice(0, 8))}</span>`;
      const meta = it.loading
        ? `<span class="att-progress" data-att-progress="${it.id}" role="progressbar" aria-label="${esc(it.name)} 준비 중"><span></span>준비 중</span>`
        : it.failed
          ? (it.isDir && typeof openFolderPickerDialog === 'function'
            ? `<button type="button" class="linkbtn" data-att-pick="${it.id}" style="font-size:11px">폴더 지정</button>`
            : it.retry ? `<button type="button" class="ghost btn-sm" data-att-retry="${it.id}" aria-label="${esc(it.name)} 업로드 실패, 다시 시도">${ICO.refresh} 실패 · 재시도</button>` : '<span class="att-chip-sz" style="color:var(--danger)">실패</span>')
          : (it.size ? `<span class="att-chip-sz">${esc(fmtSize(it.size))}</span>` : '');
      const rmLbl = it.isDir ? '첨부 폴더 제거' : '첨부 파일 제거';
      const check = ready ? `<span class="att-chip-ready" role="img" aria-label="첨부 완료" title="첨부 완료">${ICO.check}</span>` : '';
      const label = reference && it.name.toLowerCase() === reference.toLowerCase() ? '세션 참조' : it.name;
      const name = `<span class="att-chip-name"${reference ? ` data-session-ref="${reference}"` : ''}>${esc(label)}</span>`;
      const contents = visual + name + meta + check;
      const preview = ready && !it.isDir
        ? `<a href="#" class="att-preview artlink" data-apath="${esc(it.path)}" data-link-cwd="${esc(cwd || '')}" title="${'미리보기 ·'} ${esc(label)}">${contents}</a>`
        : contents;
      return `<span class="att-chip${it.failed ? ' att-failed' : ''}${it.isDir ? ' is-dir' : ''}${ready && !readyIds.has(it.id) ? ' attachment-arrived' : ''}" ${ready ? `data-att-ready="${it.id}"` : ''} title="${esc(reference ? label : it.path || it.name)}">${preview}<button type="button" class="att-chip-rm" data-att-rm="${it.id}" aria-label="${rmLbl}" title="${rmLbl}">${window.UI_ICO.close}</button></span>`;
    }).join('');
    hydrateSessionReferenceLinks(stripEl);
    const arrived = stripEl.querySelector('.attachment-arrived');
    if (arrived) {
      arrived.dataset.bytes = items.find(it => String(it.id) === arrived.dataset.attReady)?.size || 0;
      window.hubStyleFx?.feedback?.(arrived, 'attachment');
    }
    stripEl.querySelectorAll('[data-att-progress]').forEach(meter => {
      const entry = items.find(item => item.id === Number(meter.dataset.attProgress));
      if (entry?.percent != null) updateMeter(meter, entry.percent);
    });
    stripEl.querySelectorAll('[data-att-retry]').forEach(button => {
      button.onclick = () => {
        const entry = items.find(item => item.id === Number(button.dataset.attRetry));
        if (entry?.failed) void entry.retry?.();
      };
    });
    stripEl.querySelectorAll('[data-att-pick]').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.attPick);
        const found = items.find((x) => x.id === id);
        if (!found || typeof openFolderPickerDialog !== 'function') return;
        openFolderPickerDialog(cwd || '', (picked) => {
          if (!picked) return;
          found.path = picked;
          found.name = picked.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || found.name;
          found.failed = false;
          found.loading = false;
          paint();
        });
      };
    });
    stripEl.querySelectorAll('[data-att-rm]').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.attRm);
        const found = items.find((x) => x.id === id);
        if (found?.thumbUrl) try { URL.revokeObjectURL(found.thumbUrl); } catch {}
        items = items.filter((x) => x.id !== id);
        paint();
      };
    });
  };

  const addDirEntry = (dirEntry) => {
    const entry = {
      id: ++seq,
      name: dirEntry.name || 'folder',
      size: 0,
      ext: 'FOLDER',
      isDir: true,
      isImg: false,
      thumbUrl: '',
      path: null,
      loading: true,
      failed: false,
    };
    items.push(entry);
    paint();
    dirToPath(dirEntry, cwd)
      .then((res) => {
        entry.loading = false;
        if (res?.path) {
          entry.path = res.path;
          paint();
          if (res.ambiguous && typeof openFolderPickerDialog === 'function') {
            toast(`동일한 폴더가 여러 곳에 있어 가장 가까운 경로를 첨부했습니다: ${res.path}`, 6000, 'default', {
              label: '직접 선택',
              onClick: () => openFolderPickerDialog(res.path, (picked) => {
                if (!picked) return;
                entry.path = picked;
                entry.name = picked.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || entry.name;
                paint();
              }),
            });
          }
          return;
        }
        entry.failed = true;
        paint();
        const pickerAction = typeof openFolderPickerDialog === 'function'
          ? {
            label: '폴더 선택',
            onClick: () => openFolderPickerDialog(cwd || '', (picked) => {
              if (!picked) return;
              const clean = picked.replace(/[\\/]+$/, '');
              entry.path = picked;
              entry.name = clean.split(/[\\/]/).pop() || clean;
              entry.failed = false;
              entry.loading = false;
              paint();
            }),
          }
          : null;
        toast(`폴더 경로를 자동으로 찾지 못했습니다 (${entry.name})`, 6000, 'default', pickerAction);
      })
      .catch(() => {
        entry.loading = false;
        entry.failed = true;
        paint();
        toast(`폴더 경로를 확인하지 못했습니다 (${entry.name})`, 4000, 'danger');
      });
  };

  const addFiles = (fileList, dtItems = [], preEntries = null) => {
    const arr = [...(fileList || [])];
    const fileItems = [...(dtItems || [])].filter((it) => !it?.kind || it.kind === 'file');
    const fsEntries = Array.isArray(preEntries) ? preEntries : fileItems.map((it) => it.webkitGetAsEntry?.() || null);
    const total = Math.max(arr.length, fsEntries.length);
    if (!total) return;
    for (let i = 0; i < total; i++) {
      const fsEntry = fsEntries[i];
      if (fsEntry?.isDirectory) {
        addDirEntry(fsEntry);
        continue;
      }
      const f = arr[i];
      if (!f) continue;
      const extM = /\.([a-z0-9]+)$/i.exec(f.name || '');
      const ext = extM ? extM[1].toUpperCase() : 'FILE';
      const isImg = /^image\//i.test(f.type || '') || IMAGE_EXT_RE.test(f.name || '');
      let thumbUrl = '';
      if (isImg) { try { thumbUrl = URL.createObjectURL(f); } catch {} }
      const entry = {
        id: ++seq,
        name: f.name || 'image.png',
        size: f.size || 0,
        ext,
        isDir: false,
        isImg,
        thumbUrl,
        path: null,
        loading: true,
        failed: false,
      };
      items.push(entry);
      entry.retry = async () => {
        entry.loading = true;
        entry.failed = false;
        entry.percent = null;
        paint();
        try {
          entry.path = await toPath(f, cwd, percent => {
            entry.percent = percent;
            const meter = stripEl?.querySelector('[data-att-progress="' + entry.id + '"]');
            if (meter) updateMeter(meter, percent);
          });
        } catch { entry.path = null; }
        if (!items.includes(entry)) return;
        entry.loading = false;
        entry.failed = !entry.path;
        if (entry.path) delete entry.retry;
        paint();
      };
      void entry.retry();
    }
  };

  return {
    addFiles,
    addPaths: (paths, entries = null) => {
      const list = Array.isArray(paths) ? paths : [];
      const metaList = Array.isArray(entries) ? entries : null;
      for (let i = 0; i < list.length; i++) {
        const raw = list[i];
        const p = typeof raw === 'string' ? raw : raw?.path;
        if (!p) continue;
        const clean = String(p).replace(/[\\/]+$/, '');
        const filename = clean.split(/[\\/]/).pop() || clean;
        const name = typeof raw === 'object' && raw.name ? String(raw.name) : filename;
        const isDir = !!(metaList?.[i]?.isDir ?? (typeof raw === 'object' && raw?.isDir));
        const ext = isDir ? 'FOLDER' : (/\.([a-z0-9]+)$/i.exec(filename)?.[1].toUpperCase() || 'FILE');
        items.push({ id: ++seq, name, ext, isDir, path: p, thumbUrl: pathThumbnail?.(p) });
      }
      paint();
    },
    // An upload belongs to the draft that started it, even after its view is gone.
    mount(el, notify) {
      if (stripEl && stripEl !== el) {
        stripEl.replaceChildren();
        stripEl.hidden = true;
        for (const item of items) if (item.thumbUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.thumbUrl);
          item.thumbUrl = '';
        }
      }
      stripEl = el;
      onChange = notify;
      if (el) paint();
    },
    readyToSend() {
      if (items.some(item => item.failed)) {
        toast(failedAttachmentHint, 5000, 'danger');
        const button = stripEl?.querySelector('.att-failed button');
        button?.scrollIntoView({block:'nearest',inline:'nearest'});
        button?.focus({preventScroll:true});
        return false;
      }
      if (!items.some(item => item.loading)) return true;
      toast('첨부 파일을 준비하는 중입니다…');
      return false;
    },
    hasItems: () => items.length > 0,
    isLoading: () => items.some((x) => x.loading),
    snapshot: () => items.filter(x => x.path).map(({ id, path, isDir, name }) => ({ id, path, isDir, name })),
    discard: (snapshot) => {
      const ids = new Set(snapshot.map(item => item.id));
      for (const item of items) if (ids.has(item.id) && item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
      items = items.filter(item => !ids.has(item.id));
      paint();
    },
    takePaths: () => {
      const out = items.filter((x) => x.path).map((x) => quotePath(x.path));
      for (const it of items) { if (it.thumbUrl) try { URL.revokeObjectURL(it.thumbUrl); } catch {} }
      items = [];
      paint();
      return out;
    },
    clear: () => {
      for (const it of items) { if (it.thumbUrl) try { URL.revokeObjectURL(it.thumbUrl); } catch {} }
      items = [];
      paint();
    },
  };
}

function bindFilePick(root, insert, cwd, opts = {}) {
  for (const inp of root.querySelectorAll('.fpick')) {
    inp.onchange = async () => {
      const chosen = [...(inp.files || [])];
      inp.value = '';
      if (!chosen.length) return;
      if (typeof opts.onFiles === 'function' && opts.onFiles(chosen, []) !== false) return;
      const paths = [];
      for (const f of chosen) { const p = await fileToPath(f, cwd).catch(() => null); if (p) paths.push(quotePath(p)); }
      if (paths.length && insert) insert(paths.join(' ') + ' ');
    };
  }
}
const quotePath = (p) => (/[\s&()'`;,]/.test(p) ? `"${p}"` : p);
function toast(msg, ms = 4000, tone = 'default', action = null) {
  return window.showToast ? window.showToast(msg, ms, tone, action) : { remove() {} };
}
async function fileToPath(f, cwd, progress) {
  const clipShot = /^image\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) && Date.now() - f.lastModified < 60_000;
  // the original-path lookup searches THIS PC — only meaningful when the browser runs here
  if (f.size > 0 && !clipShot && !IS_MOBILE && !IS_REMOTE) {
    const r = await api('/api/locate', { method: 'POST', body: { name: f.name, size: f.size, mtime: f.lastModified, cwd } }).catch(() => ({}));
    if (r.path) return r.path;
  }
  return uploadChatFile(f, cwd, progress);
}
async function uploadChatFile(f, cwd, progress) {
  if (typeof progress === 'function') {
    return new Promise((resolve, reject) => {
      const req = new XMLHttpRequest();
      req.open('POST', '/api/upload?name=' + encodeURIComponent(f.name));
      req.setRequestHeader('x-token', TOKEN);
      req.responseType = 'json';
      req.upload.onprogress = event => {
        if (event.lengthComputable && event.total) progress(Math.floor(100 * event.loaded / event.total));
      };
      req.onload = () => resolve(req.status >= 200 && req.status < 300 ? req.response?.path : null);
      req.onerror = req.ontimeout = req.onabort = () => reject(new Error('업로드 실패'));
      req.send(f);
    });
  }
  const n = toast(`업로드 중: ${f.name} (${(f.size / 1e6).toFixed(1)}MB)`, 600_000);
  try {
    const r = await actionFetch(`/api/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'x-token': TOKEN }, body: f });
    return (await r.json()).path;
  } finally { n.remove(); }
}
async function readDirDropSignature(dirEntry) {
  const entries = [];
  try {
    const reader = dirEntry.createReader();
    for (let round = 0; round < 20 && entries.length < 60; round++) {
      const batch = await new Promise((res) => {
        try { reader.readEntries((list) => res(list || []), () => res([])); } catch { res([]); }
      });
      if (!batch.length) break;
      for (const e of batch) {
        entries.push(e);
        if (entries.length >= 60) break;
      }
    }
  } catch {}
  const children = entries.map((e) => ({ name: e.name, isDir: !!e.isDirectory }));
  const samples = [];
  for (const e of entries) {
    if (e.isDirectory || samples.length >= 3) continue;
    const f = await new Promise((res) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; res(null); } }, 800);
      try {
        e.file((file) => { if (!done) { done = true; clearTimeout(timer); res(file); } }, () => { if (!done) { done = true; clearTimeout(timer); res(null); } });
      } catch { if (!done) { done = true; clearTimeout(timer); res(null); } }
    });
    if (f) samples.push({ name: f.name, size: f.size, mtime: f.lastModified });
  }
  return { name: dirEntry.name || '', children, samples };
}

async function dirToPath(dirEntry, cwd) {
  if (!dirEntry?.name || IS_MOBILE || IS_REMOTE) return { path: null, matches: [], ambiguous: false };
  const sig = await readDirDropSignature(dirEntry);
  return api('/api/locate-dir', { method: 'POST', body: { ...sig, cwd } }).catch(() => ({ path: null, matches: [], ambiguous: false }));
}

// clipboard images sometimes come only as items (kind "file"), with dt.files empty
const clipFiles = (dt) => { const f = [...(dt?.files || [])]; return f.length ? f : [...(dt?.items || [])].filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean); };
const hasDragType = (dt, t) => {
  const types = dt?.types;
  if (!types) return false;
  if (typeof types.includes === 'function') return types.includes(t);
  if (typeof types.contains === 'function') return types.contains(t);
  return [...types].includes(t);
};
if (!window.__achDropGuard) {
  window.__achDropGuard = true;
  const allowFileDrag = (e) => {
    if (!hasDragType(e.dataTransfer, 'Files') && !hasDragType(e.dataTransfer, 'application/x-hub-path')) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'copy'; } catch {}
  };
  document.addEventListener('dragenter', allowFileDrag);
  document.addEventListener('dragover', allowFileDrag);
  document.addEventListener('drop', (e) => {
    if (hasDragType(e.dataTransfer, 'Files') || e.dataTransfer?.files?.length) {
      e.preventDefault();
    }
  });
}
function attachFileInput(el, insert, cwd, opts = {}) {
  if (!el || el.dataset.fileInput === '1') return;
  el.dataset.fileInput = '1';
  el.addEventListener('hub-file-paths', ({ detail }) => {
    const paths = Array.isArray(detail) ? detail : (detail?.paths || []);
    const entries = Array.isArray(detail) ? null : (detail?.entries || null);
    if (!paths.length) return;
    if (opts.onPaths && opts.onPaths(paths, entries) !== false) return;
    insert?.(paths.map(quotePath).join(' ') + ' ');
  });
  const handle = async (dt) => {
    const files = clipFiles(dt);
    const items = [...(dt.items || [])].filter((it) => !it?.kind || it.kind === 'file');
    // webkitGetAsEntry must be read synchronously inside the drop/paste event turn
    const entries = items.map((it) => it.webkitGetAsEntry?.() || null);
    if (!files.length && !entries.some(Boolean)) return;
    if (typeof opts.onFiles === 'function' && opts.onFiles(files, items, entries) !== false) return;
    const paths = [];
    const total = Math.max(files.length, entries.length);
    for (let i = 0; i < total; i++) {
      if (entries[i]?.isDirectory) {
        const r = await dirToPath(entries[i], cwd).catch(() => null);
        if (r?.path) paths.push(r.path);
        else toast(`폴더 경로를 자동으로 찾지 못했습니다 (${entries[i].name})`);
        continue;
      }
      if (!files[i]) continue;
      const p = await fileToPath(files[i], cwd).catch(() => null);
      if (p) paths.push(p);
    }
    if (paths.length) el.dispatchEvent(new CustomEvent('hub-file-paths', { detail: { paths } }));
  };
  const onDragHighlight = (e) => {
    if (hasDragType(e.dataTransfer, 'Files') || hasDragType(e.dataTransfer, 'application/x-hub-path')) {
      e.preventDefault();
      e.stopPropagation();
      try { e.dataTransfer.dropEffect = 'copy'; } catch {}
      el.classList.add('dropping');
    }
  };
  el.addEventListener('dragenter', onDragHighlight);
  el.addEventListener('dragover', onDragHighlight);
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('dropping'); });
  el.addEventListener('drop', (e) => {
    el.classList.remove('dropping');
    // a file chip dragged from another hub chat: hand over its path, like a dropped file
    const hubPath = e.dataTransfer?.getData?.('application/x-hub-path');
    if (hubPath) {
      e.preventDefault(); e.stopPropagation();
      el.dispatchEvent(new CustomEvent('hub-file-paths', { detail: { paths: [hubPath] } }));
      return;
    }
    if (!e.dataTransfer?.files?.length && !e.dataTransfer?.items?.length) return;
    e.preventDefault();
    e.stopPropagation();
    handle(e.dataTransfer);
  });
  // capture phase: runs before xterm's own paste handler on its textarea
  el.addEventListener('paste', (e) => {
    const dt = e.clipboardData;
    const files = clipFiles(dt);
    const inTerm = !!e.target?.classList?.contains('xterm-helper-textarea');
    if (inTerm && typeof opts.shouldPassCtrlV === 'function' && opts.shouldPassCtrlV(e, dt, files)) {
      e.preventDefault(); e.stopPropagation();
      if (typeof opts.sendCtrlV === 'function') opts.sendCtrlV();
      return;
    }
    if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    handle(dt);
  }, true);
}
// every other text box in the dashboard (new-session prompt, research message ...): a pasted
// image or file becomes its path (uploaded into hub/uploads), inserted at the cursor
const filePasteSelector = 'textarea, input:not([type]), input[type=text], input[type=search]';
if (!window.__achNativeDropListener) {
  window.__achNativeDropListener = true;
  window.addEventListener('hub-native-drop', ({ detail: { paths = [], entries = null, x = 0, y = 0 } = {} }) => {
    if (!paths.length) return;
    const scale = window.devicePixelRatio || 1;
    const hitScaled = document.elementFromPoint(x / scale, y / scale);
    const hitRaw = hitScaled?.closest('[data-file-input], ' + filePasteSelector) ? hitScaled : document.elementFromPoint(x, y);
    const target = hitScaled?.closest('[data-file-input]') ? hitScaled : (hitRaw || hitScaled);
    const dropZone = target?.closest('[data-file-input]')
      || [...document.querySelectorAll('.chat-shell[data-file-input]')].find((el) => el.offsetParent !== null)
      || [...document.querySelectorAll('[data-file-input]')].find((el) => el.offsetParent !== null);
    if (dropZone) {
      dropZone.dispatchEvent(new CustomEvent('hub-file-paths', { detail: { paths, entries } }));
      return;
    }
    const box = target?.closest(filePasteSelector) || (document.activeElement?.matches?.(filePasteSelector) ? document.activeElement : null);
    if (box && !box.disabled && !box.readOnly) insertFilePaths(box, paths);
  });
}
const desktopBridge = typeof window.__TAURI_INTERNALS__?.invoke === 'function' ? (() => {
  let picking = false;
  return {
    async pickFolder(initialPath) {
      if (picking) return null;
      picking = true;
      try {
        return await window.__TAURI_INTERNALS__.invoke('pick_folder', { initialPath });
      } finally {
        picking = false;
      }
    },
  };
})() : null;

document.addEventListener('paste', async (e) => {
  const box = e.target.closest?.(filePasteSelector);
  if (!box || box.closest('[data-file-input]') || box.classList.contains('xterm-helper-textarea')) return;
  const files = clipFiles(e.clipboardData);
  if (!files.length) return;
  e.preventDefault();
  const paths = [];
  for (const f of files) { const p = await fileToPath(f, null).catch(() => null); if (p) paths.push(p); }
  if (!paths.length) return toast('붙여넣은 파일을 올리지 못했습니다');
  insertFilePaths(box, paths);
});

function insertFilePaths(box, paths) {
  const txt = paths.map(quotePath).join(' ') + ' ', a = box.selectionStart ?? box.value.length, b = box.selectionEnd ?? a;
  box.value = box.value.slice(0, a) + txt + box.value.slice(b);
  box.selectionStart = box.selectionEnd = a + txt.length;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.focus();
}


// ---------- per-session outputs (artifacts) ----------
const ART_ICON = {
  video: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2" y="4" width="15" height="16" rx="2"/><polygon points="17 9 22 6 22 18 17 15"/></svg></span>',
  audio: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>',
  pdf: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15h6M9 11h3"/></svg></span>',
  image: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></span>',
  html: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></span>',
  markdown: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span>',
  text: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="13" y1="17" x2="8" y2="17"/></svg></span>',
  file: '<span class="ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></span>',
};
const artUrl = (sid, p, termId = '') => hubAuthUrl(`/api/artifact-file?session=${encodeURIComponent(sid || '')}${termId ? `&term=${encodeURIComponent(termId)}` : ''}&path=${encodeURIComponent(p)}`);
window.artUrl = artUrl;
const rRawUrl = (slug, rel) => hubAuthUrl(`/api/research/raw?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(rel)}`);
const fmtSize = (n) => !Number.isFinite(Number(n)) || n == null ? '—' : (n > 1e9 ? `${(n / 1e9).toFixed(1)}GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
// wrap Windows / git-bash paths with a viewable extension (already HTML-escaped text) as compact clickable file chips
function linkPaths(html) {
  const extPattern = 'mp4|webm|mov|mkv|pdf|png|apng|jpe?g|gif|webp|avif|bmp|ico|svg|html?|md|txt|log|csv|json|ya?ml|tex|py|js|ts|tsx|jsx|css|ply|glb|obj|docx?|xlsx?|pptx?|hwpx?|mmd|mermaid|mp3|wav|m4a|ogg|gltf|stl|tsv|jsonl|xml|ipynb|sqlite3?|db|zip|epub|ods';
  const mkChip = (raw) => {
    const clean = String(raw || '').replace(/&quot;/g, '');
    const file = clean.split(/[\\/]/).pop() || clean;
    const extM = /\.([a-z0-9]+)$/i.exec(file);
    const ext = extM ? extM[1].toUpperCase() : 'FILE';
    const isImg = IMAGE_EXT_RE.test(file);
    const icon = (isImg && ICO.image) || ICO.file || ICO.clip || '';
    const reference = sessionReferenceName(file);
    return `<a href="#" class="artlink art-chip" data-apath="${clean}" ${reference ? `data-session-ref="${reference}"` : `draggable="true" title="${clean}"`}>${icon}<span class="art-chip-name">${reference ? '세션 참조' : file}</span>${reference ? '' : `<span class="art-chip-ext">${ext}</span>`}</a>`;
  };
  return String(html || '')
    .replace(new RegExp(`&quot;((?:[A-Za-z]:[\\\\/]|\\/[a-z]\\/)(?:&amp;|&#39;|[^&"<>|*?])+?\\.(?:${extPattern}))&quot;`, 'gi'), (_, p) => mkChip(p))
    .replace(new RegExp(`(^|[\\s(>])((?:[A-Za-z]:[\\\\/]|\\/[a-z]\\/)[^\\s"'\`<>|*?()\\[\\]{}]+?\\.(?:${extPattern}))(?=[\\s.,;:)<]|$|&)`, 'gi'), (_, pre, p) => `${pre}${mkChip(p)}`);
}
// file types that open in the preview (everything else with a code viewer opens there)
const PREVIEW_EXT_RE = /\.(png|apng|jpe?g|gif|webp|avif|bmp|ico|svg|pdf|mp4|webm|mov|mkv|mp3|wav|m4a|ogg|html?|md|docx|xlsx|pptx|hwpx?|mmd|mermaid|ply|glb|gltf|obj|stl|csv|tsv|jsonl?|ya?ml|xml|ipynb|sqlite3?|db|zip|epub|ods)$/i;
const DRAG_MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', html: 'text/html', htm: 'text/html', md: 'text/markdown',
  txt: 'text/plain', csv: 'text/csv', json: 'application/json', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const chipPath = (el) => String((el?.dataset?.fileUrl ? decodeFileLink(el.dataset.apath) : el?.dataset?.apath) || '').replace(/&amp;/g, '&').replace(/^\/([a-z])\//i, (x, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
async function pinChatPath(sid, file) {
  const r = await api('/api/artifacts/add', { method: 'POST', body: { session: sid, path: file } }).catch((err) => ({ error: err?.message || String(err) }));
  if (r?.path) return r.path;
  toast(r?.error || '파일을 찾을 수 없습니다');
  return null;
}
// drag a file chip (chat message, preview title) out of the hub:
//  - onto the desktop / Explorer / a desktop chat app → the browser saves the file there (DownloadURL)
//  - onto another hub chat box → its path is inserted (application/x-hub-path)
//  - onto a terminal or text field → the path as text
document.addEventListener('dragstart', (e) => {
  const chip = e.target.closest?.('[data-apath][draggable="true"]');
  if (!chip || !e.dataTransfer) return;
  const file = chipPath(chip);
  if (!/^[a-z]:\\/i.test(file)) return;
  const sid = chip.dataset.asid || currentSessionId();
  const name = file.split('\\').pop();
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
  const dt = e.dataTransfer;
  dt.effectAllowed = 'copy';
  dt.setData('application/x-hub-path', file);
  dt.setData('text/plain', file);
  dt.setData('text/uri-list', `file:///${file.replace(/\\/g, '/')}`);
  if (sid) {
    dt.setData('DownloadURL', `${DRAG_MIME[ext] || 'application/octet-stream'}:${name}:${location.origin}${artUrl(sid, file)}&dl=1`);
    // the file must be one of the session's outputs before the drop target fetches it
    api('/api/artifacts/add', { method: 'POST', body: { session: sid, path: file } }).catch(() => {});
  }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('.artlink, [data-open-reference-session]');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.openReferenceSession) return select({ kind: 'recent', id: a.dataset.openReferenceSession }, 'chat');
  const path = a.dataset.fileUrl ? decodeFileLink(a.dataset.apath) : a.dataset.apath;
  const image = a.closest('.att-preview, .gemini-chat-image')?.querySelector('img');
  if (image) return previewChatImage(image.src, image.alt || base(path));
  const attachment = !!a.closest('.att-preview, .msg.user .art-chip');
  return openLinkedFile(path, Number(a.dataset.aline || 0), { cwd: a.closest('[data-link-cwd]')?.dataset.linkCwd, attachment });
}, true);

function previewChatImage(url, name) {
  const drawer = openDrawer({ title: name, width: 820, focus: true,
    bodyHTML: '<img data-chat-preview style="display:block;max-width:100%;max-height:75vh;margin:auto;object-fit:contain">' });
  const image = $('[data-chat-preview]', drawer);
  image.alt = name;
  image.onerror = () => image.replaceWith('첨부 이미지를 불러오지 못했습니다.');
  image.src = url;
}

function decodeFileLink(path) {
  try { return decodeURIComponent(path); } catch { return path; }
}

async function openMarkdownLink(file, { cwd, sid, termId }) {
  const reference = sessionReferenceName(file);
  const title = reference ? '세션 참조' : file.split(/[\\/]/).pop();
  const drawer = openDrawer({ title, width: 720, focus: true,
    bodyHTML: '<div data-markdown-body role="region" tabindex="0"><p role="status">불러오는 중…</p></div>',
    footerHTML: reference ? '<button type="button" class="primary" data-open-source hidden>원본 세션 열기</button>' : '',
  });
  const body = $('[data-markdown-body]', drawer);
  try {
    let content;
    if (reference) {
      const result = await api('/api/session/reference?name=' + encodeURIComponent(reference), { requireOk: true });
      const displayTitle = result.title || title;
      $('[role="dialog"]', drawer).setAttribute('aria-label', displayTitle);
      $('.drw-head h2', drawer).textContent = displayTitle;
      const source = $('[data-open-source]', drawer);
      source.hidden = false;
      source.onclick = () => {
        drawer.close();
        select({ kind: 'recent', id: result.sessionId }, 'chat');
      };
      content = result.content;
    } else {
      const root = cwd || window.HUB_CODE?.activeWorkspaceCwd?.() || '';
      const fileKey = pathKey(file);
      const absolute = /^(?:[a-z]:\\|\\\\)/i.test(file);
      const params = new URLSearchParams({ path: file, preview: 'markdown' });
      if (!absolute || (root && fileKey.startsWith(pathKey(root).replace(/\\+$/, '') + '\\'))) params.set('cwd', root);
      try {
        ({ content } = await api('/api/code/file?' + params, { requireOk: true }));
      } catch (error) {
        if (!sid && !termId) throw error;
        const items = await loadChatArtifactItems(sid, termId);
        const item = items.find(x => pathKey(x.path) === fileKey);
        if (!item || item.size > 1_048_576) throw error;
        const response = await actionFetch(artUrl(sid, item.path, termId));
        if (!response.ok) throw error;
        content = await response.text();
      }
    }
    if (!drawer.isConnected) return;
    body.innerHTML = md(content);
    hydrateSessionReferenceLinks(body);
    window.ACH_PREVIEW?.hydrateMermaid?.(body);
  } catch (error) {
    if (!drawer.isConnected) return;
    body.textContent = error.message;
    body.setAttribute('role', 'alert');
  }
}

const pathKey = value => value.replace(/\//g, '\\').toLowerCase();
async function openLinkedFile(path, lineNum = 0, { cwd, attachment = false } = {}) {
  const sid = currentSessionId();
  const termId = state.sel.kind === 'term' ? state.sel.id : '';
  const gen = viewGen;
  const rawPath = path.replace(/^[\\/](?=[a-z]:[\\/])/i, '').replace(/^\/([a-z])\//i, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
  if (/\.md$/i.test(rawPath)) {
    const sourceId = sid || (['structured', 'gemini'].includes(state.sel.kind) ? state.sel.id : '');
    return openMarkdownLink(rawPath, { cwd, sid: sourceId, termId });
  }
  if (!sid && !termId && !attachment) return toast('세션을 알 수 없습니다');
  if (lineNum > 0 && window.HUB_CODE) {
    return window.HUB_CODE.open({ path: rawPath, line: lineNum });
  }
  const isAbsolute = /^(?:[a-z]:\\|\\\\)/i.test(rawPath);
  const previewListed = async (file) => {
    const want = pathKey(file);
    const items = await loadChatArtifactItems(sid, termId);
    if (gen !== viewGen) return true;
    const it = items.find(x => pathKey(x.path) === want || (!isAbsolute && pathKey(x.path).endsWith(`\\${want}`)));
    if (!it) return false;
    if (!attachment && sid && window.ACH_PREVIEW?.hasActive() && ['html', 'markdown', 'image', 'pdf', 'text', 'video', 'audio'].includes(it.kind)) {
      window.ACH_PREVIEW.openArtifact(sid, it);
    } else {
      await openArtifact(sid, it, artUrl(sid, it.path, termId), artifactChatTarget());
    }
    return true;
  };
  try {
    if ((sid || termId) && await previewListed(rawPath)) return;
    if (attachment) {
      if (IMAGE_EXT_RE.test(rawPath) && /[\\/]uploads[\\/]/i.test(rawPath)) {
        return previewChatImage(geminiImageUrl(rawPath), base(rawPath));
      }
      const root = cwd || window.HUB_CODE?.activeWorkspaceCwd?.();
      if (!root) throw new Error('첨부한 파일을 현재 세션에서 찾을 수 없습니다.');
      const qs = new URLSearchParams({ cwd: root, path: rawPath });
      const item = await api('/api/code/preview?' + qs, { requireOk: true });
      if (gen === viewGen) await openArtifact(null, item, hubAuthUrl('/api/code/preview?' + qs + '&raw=1'));
      return;
    }
    // a file named in the chat but not auto-detected (e.g. written outside the session folder):
    // register it as this session's output so it previews like any other result
    if (sid && /^[a-z]:\\/i.test(rawPath) && (!window.HUB_CODE || PREVIEW_EXT_RE.test(rawPath))) {
      const added = await pinChatPath(sid, rawPath);
      if (gen !== viewGen) return;
      if (added && await previewListed(added)) return;
    }
  } catch (error) {
    if (gen === viewGen) toast(error.message, 5000, 'danger');
    return;
  }
  if (window.HUB_CODE && !/\.(png|jpe?g|gif|webp|bmp|ico|pdf|mp4|webm|mov|mp3|wav|zip|tar|gz|exe|dll|woff2?)$/i.test(rawPath)) {
    return window.HUB_CODE.open({ cwd, path: rawPath, line: lineNum || 1 });
  }
  toast('산출물로 인식되지 않은 파일입니다 (파일이 없거나 숨김 처리됨)');
}
function currentSessionId() {
  const s = state.sel;
  if (s.kind === 'recent') return s.id;
  if (s.kind === 'term') return state.terms.find((x) => x.id === s.id)?.sessionId || null;
  if (s.kind === 'console') {
    const c = state.consoles.find((x) => String(x.id) === s.id);
    return (c && sessionOfConsole(c)?.sessionId) || s.session || null;
  }
  return null;
}

function artifactTermTarget(term) {
  return {kind:'term', id:String(term.id), startedAt:term.startedAt, sessionId:term.sessionId || undefined};
}

function artifactTermFor(target) {
  if (target?.kind !== 'term' || !target.startedAt) return;
  return state.terms.find(t => t.exited === null && !t.restoring && String(t.id) === String(target.id)
    && t.startedAt === target.startedAt && (!target.sessionId || t.sessionId === target.sessionId));
}

function artifactTargetChanged() {
  return Object.assign(new Error('세션 상태가 변경되었습니다. 보낼 세션을 확인해 주세요.'),{code:'SESSION_CHANGED',delivery:'not-sent'});
}

function artifactChatTarget() {
  const { kind, id } = state.sel;
  if (kind === 'term') {
    const term = state.terms.find(t => String(t.id) === String(id));
    if (term) return artifactTermTarget(term);
  }
  return id != null && ['term', 'recent', 'console'].includes(kind) ? { kind, id } : null;
}

function artifactReviewTarget(target) {
  if (target?.kind !== 'recent') return target;
  const matches = state.terms.filter(t => t.exited === null && t.sessionId === target.id);
  if (!matches.length) return target;
  return matches.length === 1 ? artifactTermTarget(matches[0]) : null;
}

function askArtifactQuestion(items, target = artifactChatTarget()) {
  const paths = items.map(item => item?.abs || item?.path).filter(Boolean);
  if (target && paths.length && stageReviewInChat('', paths, target)) return true;
  toast('산출물을 연결할 세션을 열어 주세요.');
  return false;
}

function canReviewArtifactArea(item) {
  return item?.kind === 'image' || item?.kind === 'html';
}

async function inferChatArtifacts(text, { chatHost, sid, termId } = {}) {
  const preview = window.ACH_PREVIEW?.getActiveController()?.activeArtifact?.(sid);
  const refersToResult = /(?:이|그|저|방금|직전|위의?)\s*(?:만든\s*)?(?:결과|산출물|파일|데이터|보고서|리포트|출력(?:물)?|표|그래프)(?:은|는|이|가|을|를|도|만|의|에서|에|으로|로|와|과|랑)?(?![\p{L}\p{N}_])|(?:이|그)거\s*(?:뭐야|뭔지|설명|요약|확인|분석|비교)|\b(?:this|that|the latest|the previous)\s+(?:result|output|artifact|file|data|report|chart)s?\b/iu;
  const aboutPreview = /^(?:설명해\s*줘|요약해\s*줘|분석해\s*줘|비교해\s*줘|확인해\s*줘|(?:이게\s*)?뭐야|(?:explain|summarize|analyse|analyze|compare)(?: it)?)[.!?\s]*$/i;
  if (!refersToResult.test(text) && !(preview && aboutPreview.test(text))) return [];
  if (preview?.path) return [preview.path];
  if ((!sid && !termId) || chatHost?.querySelector('.msg.user.msg-pending')) return [];
  const last = [...(chatHost?.querySelectorAll('.msg.user[data-mi], .msg.assistant[data-mi]') || [])].at(-1);
  if (!last?.classList.contains('assistant')) return [];
  const bubble = $('.msg-bubble', last);
  if (bubble?._chatArtifactPaths) return bubble._chatArtifactPaths;
  const output = bubble?.textContent?.trim();
  if (!output) return [];

  const items = await loadChatArtifactItems(sid, termId);
  return chatResultArtifacts(output, '', items).map(item => item.path);
}

async function loadChatArtifactItems(sid, termId, signal = AbortSignal.timeout(1800), fresh = false) {
  const { items = [] } = await api(`/api/artifacts?session=${encodeURIComponent(sid || '')}${termId ? `&term=${encodeURIComponent(termId)}` : ''}${fresh ? '&details=1&fresh=1' : ''}`, {
    requireOk: true,
    signal,
  });
  return items;
}

const chatCodeFile = /\.(?:[cm]?[jt]sx?|css|[sa]css|sass|less|vue|svelte|py[wi]?|rb|php|java|kt[s]?|swift|go|rs|c|cc|cpp|cxx|h|hh|hpp|cs|csproj|sln|dart|lua|scala|sql|sh|bash|zsh|ps1|bat|cmd|toml|ini|ya?ml)$/i;

function isChatImplementationPath(file) {
  const path = String(file || '').replace(/\\/g, '/');
  return chatCodeFile.test(path) || /(?:^|\/)(?:src|public|i18n|locales|tests?|fixtures|node_modules|\.github)\//i.test(path)
    || /(?:^|\/)(?:package(?:-lock)?\.json|tsconfig(?:\.[^/]+)?\.json|composer\.json|(?:pnpm-lock|yarn)\.(?:yaml|lock))$/i.test(path);
}

const normalizeChatFile = value => String(value || '').replace(/\\/g, '/').toLowerCase();

// Deduplicate once per response. A bare name is safe only if one session file owns it.
function indexChatArtifacts(items) {
  const unique = new Map();
  for (const item of items) {
    if (!item.path) continue;
    const path = normalizeChatFile(item.path);
    if (!unique.has(path) || item.source === 'pinned') unique.set(path, item);
  }
  const names = new Map();
  const files = [];
  for (const [path, item] of unique) {
    const name = normalizeChatFile(item.name || path.split('/').pop());
    names.set(name, (names.get(name) || 0) + 1);
    files.push({ item, path, name });
  }
  for (const file of files) file.uniqueName = names.get(file.name) === 1;
  return files;
}

function chatResultEvidence(output, request) {
  const links = [];
  if (output.includes('](')) for (const m of output.matchAll(/\[([^\]\r\n]*)\]\(\s*<?((?:[^()<>\r\n]|\([^()\r\n]*\))+)>?\)/g)) {
    const label = m[1].trim().replace(/^`|`$/g,'');
    let dest = m[2].trim().replace(/\s+["'][^"']*["']$/, '').replace(/^file:\/\/(?=\/)/i, '').replace(/[?#].*$/, '');
    if (/^[a-z]+:\/\//i.test(dest)) continue;
    try { dest = decodeURIComponent(dest); } catch {}
    dest = dest.replace(/^\/(?=[a-z]:[\\/])/i, '');
    if ((pathKey(label) === pathKey(dest) && /[\\/]/.test(dest)) || /^(?:경로|위치|참고|path|location)$/i.test(label)) continue;
    links.push(dest.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase());
  }
  // A session file can be an input or an old build. Require delivery evidence in this answer.
  const delivery = /(?:산출물|결과물|내보낸|내보냈|다운로드|만들었|만들어\s*두|생성(?:했|된|한|\s*결과|\s*완료)|저장(?:했|된|한|\s*완료)|작성(?:했|된|한|\s*완료)|첨부했|\b(?:deliverable|artifact|exported|download|saved|created|generated|attached)\b)/i;
  let section = false;
  const lines = String(output).split('\n').filter(line => {
    const entry = /^\s*(?:[-*+] |\d+[.)] )/.test(line);
    if (line.trim() && !entry) section = /^\s*[#* ]*(?:생성한 파일|결과 파일|산출물|결과물|다운로드|deliverables?|outputs?)[ *:：]*$/i.test(line);
    if (entry && section && !/실패|누락|미생성|not (?:created|saved)/i.test(line)) {
      const file = normalizeChatFile(line.replace(/^\s*(?:[-*+] |\d+[.)] )/, '').trim().replace(/^\x60|\x60$/g, '')).replace(/^\.\//, '');
      if (/^[^<>[\]:?*]+\/[^/]+\.[a-z0-9]{1,12}$/i.test(file) && !isChatImplementationPath(file)) links.push(file);
      return true;
    }
    // Try a filename only at a token boundary, not at every byte of a long log line.
    const prose = line.replace(/`[^`]*`|(?:[a-z]:|file:)\S+|(?<![^\s`])\S+\.\w+\b/gi, ' ');
    return delivery.test(prose) && !/(?:경로만|생성하지|저장하지|실패|not (?:created|saved))/i.test(prose);
  });
  const completed = /(?:완료했습니다|완성했습니다|\bcompleted\b)/i.test(output)
    && /(?:만들|작성|생성|내보내|저장|렌더링|\b(?:create|generate|export|save|render)\b)/i.test(request);
  if (!links.length && !lines.length && !completed) return null;
  return { links, lines: lines.map(normalizeChatFile), output: normalizeChatFile(output),
    request: completed ? normalizeChatFile(request) : '' };
}

function mentionsChatFile(text, name, basename = false) {
  if (!name) return false;
  for (let i=text.indexOf(name); i>=0; i=text.indexOf(name,i+1)) {
    if (basename && /[\p{L}\p{N}_.\/\-]/u.test(text[i-1]||'')) continue;
    if (!/^(?:[a-z0-9_/\-]|\.[a-z0-9])/i.test(text.slice(i+name.length))) return true;
  }
  return false;
}

function matchChatArtifacts(evidence, files) {
  if (!evidence) return [];
  const { links, lines, output, request } = evidence;
  const results = new Set();
  for (const dest of links) {
    if (!dest) continue;
    const matches = files.filter(file => file.path === dest || file.path.endsWith('/' + dest));
    if (matches.length !== 1) continue;
    const { item } = matches[0];
    if (item.source === 'pinned' || !chatCodeFile.test(item.path)) results.add(item);
  }
  if (lines.length || request) {
    for (const { item, path, name, uniqueName } of files) {
      if (!mentionsChatFile(output, path) && !(uniqueName && mentionsChatFile(output, name, true))) continue;
      if (item.source !== 'pinned' && isChatImplementationPath(item.path)) continue;
      const mentions = text => mentionsChatFile(text, path) || mentionsChatFile(text, name, true);
      if (lines.some(mentions) || (request && mentions(request))) results.add(item);
    }
  }
  return [...results];
}

function chatResultArtifacts(output, request, items) {
  return matchChatArtifacts(chatResultEvidence(output, request), indexChatArtifacts(items));
}

async function showChatArtifactPreviews(rows, sid, termId, scroller, readItems = () => loadChatArtifactItems(sid, termId), retry) {
  if (!rows.length || (!sid && !termId)) return;
  // Restore existing cards before the transcript render finishes calculating its scroll position.
  const scope = `${sid || ''}:${termId || ''}`;
  for (const row of rows) {
    const cardState = row.previous?._chatArtifactState;
    if (row.bubble && cardState?.scope === scope && cardState.output === row.output) {
      const anchor = row.outcome || row.bubble;
      if (anchor.nextElementSibling !== row.previous) anchor.after(row.previous);
      row.bubble._chatArtifactPaths = cardState.paths;
    } else row.previous = null;
  }
  const current = Symbol();
  const evidence = new Map();
  for (const { bubble, output, request } of rows) {
    if (!bubble?.isConnected) continue;
    bubble._previewRequest = current;
    const hint = chatResultEvidence(output, request);
    if (hint) evidence.set(bubble, hint);
  }
  // Plain source references need neither a file listing nor card layout.
  const items = evidence.size ? await readItems().catch(() => null) : [];
  const latestRow = rows.find(r=>r.latest && evidence.has(r.bubble) && r.bubble.isConnected && r.bubble._previewRequest===current);
  if (latestRow && retry) {
    const hint = evidence.get(latestRow.bubble);
    const links = hint.links.filter(path=>!chatCodeFile.test(path));
    const listed = (items || []).map(it=>normalizeChatFile(it.path));
    if (!items || links.some(path=>!listed.some(file=>file===path || file.endsWith('/'+path))) ||
        (!links.length && hint.lines.length && !matchChatArtifacts(hint,indexChatArtifacts(items)).length)) retry(latestRow);
  }
  if (!items || !rows.some(({ bubble }) => bubble?.isConnected && bubble._previewRequest === current)) return;
  const files = indexChatArtifacts(items);
  const changes = [];
  for (const { bubble, output, observation, outcome, latest, request, verification, previous } of rows) {
    if (!bubble?.isConnected || bubble._previewRequest !== current) continue;
    const matches = matchChatArtifacts(evidence.get(bubble), files);
    if (observation && !matches.some(item => item.path === observation.item.path)) matches.unshift(observation.item);
    bubble._chatArtifactPaths = [...new Set(matches.map(item => item.path))];
    const visible = matches.filter(item => item.path !== observation?.item.path || !observation.thumbnail);
    const dataFiles = visible.filter(item => /^(csv|tsv|json)$/i.test(item.ext));
    const rowCount = latest && dataFiles.length === 1 ? requestedArtifactRows(request) : null;
    const signature = JSON.stringify([latest, rowCount, verification?.runs.map(run => run.id), visible.length,
      visible.map(({ path, title, name, ext, kind, size, mtime }) => [path, title, name, ext, kind, size, mtime])]);
    if (previous?._chatArtifactState.signature === signature) {
      previous._chatArtifactState.paths = bubble._chatArtifactPaths;
      continue;
    }
    if (!visible.length && !previous) continue;
    const group = document.createElement('div');
    group.className = 'chat-result-previews';
    group._chatArtifactState = { scope, output, signature, paths: bubble._chatArtifactPaths };
    for (const item of visible) {
      const url = artUrl(sid, item.path, termId);
      const count = item === dataFiles[0] ? rowCount : null;
      const publish = count !== null && verification && !verification.runs.some(run => run.kind === 'data' && run.path === item.path)
        ? (actual, version) => void saveVerification({ sid, at: verification.at, stamp: verification.stamp, kind: 'data',
          path: item.path, version, criteria: { expected: count }, evidence: { actual } }).catch(error => toast(error.message))
        : null;
      const card = createChatArtifactCard(sid, item, url, { termId, count, publish });
      const old = previous && [...previous.children].find(c => c.dataset.file === item.path);
      card.dataset.file = item.path;
      if (old?.open) card.open = true;
      group.append(card);
    }
    changes.push({ anchor: outcome || bubble, previous, group: visible.length ? group : null });
  }
  if (!changes.length) return;

  // Keep the visible message still. Never read layout between card changes.
  const host = scroller?.isConnected && scroller.querySelector('#chatMsgsHost');
  const stick = host && ChatFeed.atEnd(scroller) && !scroller._editingPrompt?.();
  const reading = host && !stick && ChatFeed.anchor(scroller, host);
  // The live answer can occupy the whole viewport, below the last transcript row.
  const gap = host && !stick && !reading ? scroller.scrollHeight - scroller.scrollTop : 0;
  for (const { anchor, previous, group } of changes) {
    if (!group) previous.remove();
    else if (previous) previous.replaceWith(group);
    else anchor.after(group);
  }
  if (reading) ChatFeed.restore(scroller, host, reading, scroller.scrollTop);
  else if (host) scroller.scrollTop = scroller.scrollHeight - gap;
}

function onHubFileHost() {
  if (window.QUICK_TUNNEL || window.HUB_RELAY) return false;
  return window.HUB_FILE_HOST ?? ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
}

// The relay buffers each response. Request bounded ranges even on the first click.
async function downloadRelayArtifact(link, url) {
  if (link.dataset.receiving) return;
  link.dataset.receiving = '1';
  const label = link.textContent, original = link.href;
  const parts = [], chunk = 524288, ctrl = new AbortController();
  let total, tag, next = 1, done = 0;
  async function read(i) {
    const start = i * chunk, end = start + chunk - 1;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (ctrl.signal.aborted) throw Error();
      try {
        const r = await fetch(url, {
          headers: {Range:'bytes='+start+'-'+end}, cache:'no-store', redirect:'error',
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(18000)])
        });
        const range = r.headers.get('content-range');
        if (!i && r.status === 416 && range === 'bytes */0') { total = 0; return; }
        const size = Number(range?.split('/')[1]), last = Math.min(end, size - 1);
        const etag = r.headers.get('etag');
        if (r.status !== 206 || !etag || !Number.isSafeInteger(size) || last < start ||
            range !== 'bytes '+start+'-'+last+'/'+size || (i && (size !== total || etag !== tag))) throw Error();
        const bytes = await r.blob();
        if (bytes.size !== last - start + 1) throw Error();
        if (!i) { total = size; tag = etag; }
        parts[i] = bytes;
        done += bytes.size;
        link.textContent = Math.floor(100 * done / total)+'%';
        return;
      } catch (e) {
        if (attempt === 2 || ctrl.signal.aborted) throw e;
        await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
  }
  async function worker() {
    while (next * chunk < total) await read(next++);
  }
  try {
    link.textContent = '받는 중…';
    await read(0);
    await Promise.all([worker(), worker()]);
    if (done !== total) throw Error();
    const type = /\.apk$/i.test(link.download) ? 'application/vnd.android.package-archive' : 'application/octet-stream';
    const saved = URL.createObjectURL(new Blob(parts, {type}));
    link.href = saved;
    link.textContent = '다시 저장';
    const save = document.createElement('a');
    save.href = saved;
    save.download = link.download || 'file';
    document.body.append(save);
    save.click();
    save.remove();
    setTimeout(() => {
      URL.revokeObjectURL(saved);
      if (link.href === saved) { link.href = original; link.textContent = label; }
    }, 120000);
  } catch {
    ctrl.abort();
    link.textContent = '다시 시도';
    toast('다운로드 실패 · 연결과 파일 상태를 확인해 주세요.', 4000, 'danger');
  } finally {
    delete link.dataset.receiving;
  }
}

if (typeof hubRelayPrefix === 'string' && hubRelayPrefix) document.addEventListener('click', event => {
  const link = event.target.closest?.('a[download][href]');
  if (!link || link.origin !== location.origin) return;
  const url = new URL(link.href);
  if (url.pathname !== hubRelayPrefix+'/api/artifact-file' && url.pathname !== '/api/artifact-file') return;
  if (url.searchParams.get('dl') !== '1') return;
  event.preventDefault();
  event.stopPropagation();
  downloadRelayArtifact(link, hubRelayPrefix+'/api/artifact-file'+url.search);
}, true);

function artifactDeviceActions(item, sid, termId, url) {
  if (!onHubFileHost()) return url ? [
    {label:'다운로드', href:url+'&dl=1', download:item.name || 'file'}
  ] : [];
  const path = item.abs || item.path;
  if (!path) return [];
  const folder = {id:'avOpenDir',label:'폴더 열기',icon:ICO.folder,onClick:()=>openArtifactFolder(path)};
  // Reveal executables, scripts and unrecognised formats without launching them.
  if (!(sid || termId) || !/\.(?:pdf|txt|md|csv|tsv|json|html?|png|jpe?g|gif|webp|svg|bmp|mp[34]|wav|mov|webm|m4a|zip|docx|xlsx|pptx|hwpx?)$/i.test(path))
    return [folder];
  return [{id:'avOpenNative',label:'파일 열기',icon:ICO.external,
    onClick:()=>openArtifactNative(sid,termId,path)},folder];
}

function createChatArtifactCard(sid, item, url, { termId = '', count = null, publish = null } = {}) {
  const card = document.createElement('details');
  card.className = 'chat-result-card';
  const image = item.kind === 'image';
  const target = artifactChatTarget();
  const [primary, folder] = artifactDeviceActions(item, sid, termId, url);
  card.innerHTML = `<summary class="chat-result-preview" title="${esc(item.path)}">
    ${image ? `<span class="chat-result-image-icon" aria-hidden="true">${ART_ICON.image}</span><img loading="lazy" src="${esc(url)}" alt="">` : (ART_ICON[item.kind] || ART_ICON.file)}
    <span><b>${esc(item.title || item.name)}</b><small>${esc((item.ext || 'FILE').toUpperCase())} · ${fmtSize(item.size)}</small></span>
    ${primary?.href ? `<a class="chat-result-download" href="${esc(primary.href)}" download="${esc(primary.download)}" aria-label="${esc(item.name)} 다운로드">다운로드</a>`
      : primary ? `<button type="button" class="btn-sm chat-result-open" aria-label="${esc(item.name)} ${primary.label}">${primary.label}</button>` : ''}
  </summary><div class="chat-result-body">
    <div class="chat-result-content"></div>
    <div class="chat-result-actions">
      ${folder ? '<button type="button" class="ghost btn-sm" data-result-folder>폴더 열기</button>' : ''}
      ${window.hubConvert?.accepts(item) ? '<button type="button" class="ghost btn-sm" data-result-convert>F_Converter</button>' : ''}
      ${target ? '<button type="button" class="ghost btn-sm" data-result-ask>이 결과에 질문</button>' : ''}
      <button type="button" class="ghost icon-btn btn-sm chat-result-expand" aria-label="확대해서 열기" title="확대해서 열기">
        <span aria-hidden="true"></span>
      </button>
    </div>
  </div>`;
  if (primary?.onClick) card.querySelector('.chat-result-open').onclick = primary.onClick;
  if (folder) card.querySelector('[data-result-folder]').onclick = folder.onClick;
  card.querySelector('[data-result-convert]')?.addEventListener('click', () => window.hubConvert.open(item, url));
  const thumbnail = card.querySelector('summary img');
  thumbnail?.addEventListener('error', () => {
    thumbnail.remove();
  }, { once: true });
  card.querySelector('[data-result-ask]')?.addEventListener('click', () => askArtifactQuestion([item], target));
  card.querySelector('.chat-result-expand').onclick = () => {
    const inline = window.ACH_PREVIEW;
    if (sid && inline?.hasActive() && ['html', 'markdown', 'image', 'pdf', 'text', 'video', 'audio'].includes(item.kind)) {
      inline.openArtifact(sid, item);
    } else openArtifact(sid, item, url, target);
  };
  card.addEventListener('contextmenu', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    e.preventDefault();
    openArtifactContextMenu(e.clientX, e.clientY, buildArtifactContextEntries(item, {
      sid, termId,
      itemUrl: url,
      target,
      onPreview: () => openArtifact(sid, item, url, target),
    }), document.body, card);
  });
  const content = card.querySelector('.chat-result-content');
  let loaded = false;
  card.addEventListener('toggle', async () => {
    if (!card.open || loaded) return;
    loaded = true;
    if (image) {
      const preview = document.createElement('img');
      preview.alt = item.title || item.name;
      preview.addEventListener('load', () => {
        preview.classList.toggle('is-portrait', preview.naturalHeight > preview.naturalWidth * 1.25);
      }, { once: true });
      preview.addEventListener('error', () => {
        loaded = false;
        content.textContent = '파일 미리보기를 불러오지 못했습니다.';
      }, { once: true });
      preview.src = url;
      content.replaceChildren(preview);
    } else if (item.kind === 'html') {
      const frame = document.createElement('iframe');
      frame.className = 'chat-result-html';
      frame.title = 'HTML 정적 미리보기';
      frame.setAttribute('sandbox', '');
      frame.src = url;
      const note = document.createElement('button');
      note.className = 'btn-sm ghost chat-static-open';
      note.type = 'button';
      note.textContent = '정적 미리보기 · 전체 보기에서 열기';
      note.onclick = () => card.querySelector('.chat-result-expand').click();
      content.replaceChildren(note,frame);
    } else if (item.kind === 'text' || item.kind === 'markdown') {
      content.textContent = '불러오는 중…';
      try {
        if (/^(csv|tsv|json)$/i.test(item.ext)) {
          const onFix = target ? text => stageReviewInChat(text, [], target) : null;
          if (await renderChatArtifactData(content, item, url, count, onFix, publish)) return;
        }
        const snippet = await readChatArtifactSnippet(url);
        const pre = document.createElement('pre');
        pre.className = 'mdpre';
        pre.textContent = snippet || '빈 파일';
        content.replaceChildren(pre);
      } catch {
        loaded = false;
        content.textContent = '파일 미리보기를 불러오지 못했습니다.';
      }
    } else {
      content.textContent = '확대 버튼으로 파일을 열 수 있습니다.';
    }
  });
  return card;
}

async function readChatArtifactSnippet(url) {
  const response = await fetch(url, { headers: { Range: 'bytes=0-2047' }, signal: AbortSignal.timeout(5000) });
  if (response.status === 416 && response.headers.get('content-range') === 'bytes */0') return '';
  const size = Number(response.headers.get('content-length') || Infinity);
  if (!response.ok || (response.status !== 206 && size > 2048)) {
    await response.body?.cancel();
    throw new Error('Artifact preview unavailable');
  }
  const lines = (await response.text()).trimEnd().split(/\r?\n/);
  const snippet = lines.slice(0, 5).map(line => line.length > 160 ? `${line.slice(0, 160)}…` : line).join('\n');
  return snippet + (lines.length > 5 || size >= 2048 ? '\n…' : '');
}

function artifactRecipients() {
  return state.terms.filter(t => t.exited === null && !t.restoring && t.startedAt)
    .map(t => ({...artifactTermTarget(t),label:termLabel(t),agent:t.agent}));
}

// research outputs are listed relative to the project folder
const rAbs = (dir, rel) => `${String(dir || '').replace(/[\\/]+$/, '')}\\${String(rel).replace(/\//g, '\\')}`;

// A PC file (session output, research output) → a running dashboard terminal: the path goes into its
// input (with a message: sent). Sessions open the path themselves — nothing is copied.
function sendPathDialog(abs, { message = '', attachment = '', onSent, sendReview, ...drawerOptions } = {}) {
  const targets = artifactRecipients();
  const active = artifactReviewTarget(artifactChatTarget());
  const cur = active?.kind === 'term' && artifactTermFor(active) ? active.id : targets.length === 1 ? targets[0].id : '';
  const body = `
    <div class="mono" style="word-break:break-all">${esc(abs)}</div>
    <label>보낼 세션<br>${targets.length ? `<select id="spT" style="width:100%">${cur ? '' : '<option value="">보낼 세션 선택</option>'}${targets.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === cur ? 'selected' : ''}>t:${esc(t.id)} ${esc(t.label)}</option>`).join('')}</select>` : '<div class="empty">열려 있는 대시보드 터미널이 없습니다</div>'}</label>
    <label>함께 보낼 말 (비우면 경로만 입력칸에 넣고 전송하지 않음)<br><textarea id="spM" rows="3" style="width:100%" placeholder="예: 이 결과 보고 다음 실험 계획 세워줘"></textarea></label><div id="spStatus" role="status"></div>`;
  const d = openDrawer({ title: '세션에 보내기', bodyHTML: body, footerHTML: `<button data-drw-close>취소</button><button class="primary" id="spOk" ${targets.length ? '' : 'disabled'}>보내기</button>`, width: 440, ...drawerOptions });
  const input = $('#spM', d), picker = $('#spT', d), button = $('#spOk', d), status = $('#spStatus', d);
  input.value = message;
  let uncertain = false, busy = false;
  const sync = () => {
    button.disabled = busy || !picker?.value;
    button.textContent = busy ? '전달 중…' : input.value.trim() ? '보내기' : '경로 넣기';
    input.readOnly = busy;
    if (picker) picker.disabled = busy;
  };
  input.oninput = sync;
  if (picker) picker.onchange = () => { status.textContent = ''; sync(); };
  sync();
  button.onclick = async () => {
    if (busy || button.disabled) return;
    const target = targets.find(t => t.id === picker.value);
    const msg = input.value.trim();
    const text = [msg, quotePath(abs), attachment ? quotePath(attachment) : ''].filter(Boolean).join('\n') + (msg ? '' : ' ');
    busy = true;
    sync();
    let result;
    try {
      if (uncertain && !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
      if (!button.isConnected) return;
      status.textContent = '';
      result = sendReview && msg ? await sendReview(target,text) : await sendArtifactReviewToTerm(target,text,!!msg);
    } catch (error) {
      uncertain = error.delivery !== 'not-sent';
      status.textContent = uncertain ? `전달 여부 확인 필요 · ${error.message}` : error.message;
      if (!button.isConnected) toast(status.textContent,6000,'danger');
      return;
    } finally {
      busy = false;
      sync();
    }
    d.close();
    toast(result?.queued ? '전송 대기열에 추가했습니다.' : msg ? '세션에 보냈습니다' : '경로를 세션 입력칸에 넣었습니다');
    try { await onSent?.(); } catch (error) { toast(error.message,4000,'danger'); }
  };
}

// picker for the terminal input bar: outputs of this session, another dashboard session, or a research project
function pickArtifact(onPath) {
  const seenSids = new Set();
  const termSources = state.terms.map((t) => {
    const sid = resolveTermSessionId(t) || `term:${t.id}`;
    seenSids.add(sid);
    return { v: 's:' + sid, label: `터미널 t:${t.id} · ${termLabel(t)}`, cur: state.sel.kind === 'term' && String(state.sel.id) === String(t.id) };
  });
  const recentSources = visibleRecentSessions().filter((r) => r.sessionId && !seenSids.has(r.sessionId)).slice(0, 15).map((r) => ({
    v: 's:' + r.sessionId,
    label: `최근 · ${(r.title || r.firstPrompt || r.sessionId).slice(0, 42)}`,
    cur: false,
  }));
  const sources = [
    ...termSources,
    ...(state.research || []).map((p) => ({ v: 'r:' + p.slug, label: `연구 · ${p.name}` })),
    ...recentSources,
  ];
  const body = `
    <div class="row"><select id="paS" style="flex:1;min-width:0">${sources.map((x) => `<option value="${esc(x.v)}" ${x.cur ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
      <label class="row" style="gap:4px"><input type="checkbox" id="paAll"> 모든 파일</label></div>
    <div id="paB" style="flex:1;overflow:auto">불러오는 중…</div>`;
  const d = openDrawer({ title: '산출물 넣기', bodyHTML: body, footerHTML: '<button data-drw-close>닫기</button>', width: 520 });
  let list = [], seq = 0;
  const paint = async () => {
    const my = ++seq; // a slower earlier load must not overwrite the source picked since
    const v = $('#paS', d).value || '';
    if (!v) { $('#paB', d).innerHTML = '<div class="empty">세션이나 연구가 없습니다</div>'; return; }
    $('#paB', d).innerHTML = '<div class="empty">불러오는 중…</div>';
    let next;
    try {
      if (v.startsWith('s:')) {
        const r = await api(`/api/artifacts?session=${encodeURIComponent(v.slice(2))}`);
        next = (r.items || []).filter((x) => $('#paAll', d).checked || x.main).map((x) => ({ abs: x.path, name: x.title || x.name, kind: x.kind, size: x.size, mtime: x.mtime }));
      } else {
        const r = await api(`/api/research/detail?slug=${encodeURIComponent(v.slice(2))}`);
        const INTERNAL = /^(CLAUDE|JOURNAL|INBOX|DECISIONS|FAILED|QUESTIONS|MEMORY|README|BRIEF|STATE)\.md$/i;
        const main = (f) => ['video', 'audio', 'pdf', 'image', 'html'].includes(f.kind) || /^(docx|xlsx|pptx|ply|glb|obj)$/.test(f.ext) || (f.kind === 'markdown' && !INTERNAL.test(f.name)) || /(^|\/)main\.tex$/i.test(f.path);
        next = (r.outputs || []).filter((f) => $('#paAll', d).checked || main(f)).map((f) => ({ abs: rAbs(r.dir, f.path), name: f.path, kind: f.kind, size: f.size, mtime: f.mtime }));
      }
    } catch (er) { if (my === seq) $('#paB', d).innerHTML = `<div class="err">${esc(er.message)}</div>`; return; }
    if (my !== seq) return;
    list = next.sort((a, b) => b.mtime - a.mtime);
    $('#paB', d).innerHTML = list.map((x, i) => `<div class="ofile" data-pa="${i}" style="cursor:pointer"><span>${ART_ICON[x.kind] || ART_ICON.file} ${esc(x.name)}</span><span class="empty">${fmtSize(x.size)} · ${relTime(x.mtime)}</span></div>`).join('')
      || '<div class="empty">산출물이 없습니다 ("모든 파일"을 켜면 코드·데이터도 보입니다)</div>';
  };
  $('#paS', d).onchange = paint;
  $('#paAll', d).onchange = paint;
  $('#paB', d).onclick = (e) => { const it = e.target.closest('[data-pa]'); if (!it) return; d.close(); onPath(list[Number(it.dataset.pa)].abs); };
  paint();
}

// time order with day headers (오늘 / 어제 / 9월 25일 (목)); newest or oldest first, remembered per viewer
let artOrder = 'new';
let artGroup = 'time'; // 'time' | 'folder'
try {
  artOrder = localStorage.getItem('ccd.artOrder') || 'new';
  artGroup = localStorage.getItem('ccd.artGroup') || 'time';
} catch {}
const LIBREOFFICE_INSTALL_CMD = 'winget install --id TheDocumentFoundation.LibreOffice -e';
const LIBREOFFICE_DOWNLOAD_URL = 'https://www.libreoffice.org/download/download-libreoffice/';
const artOrderSel = () => `<select id="artOrder" aria-label="정렬" title="정렬"><option value="new" ${artOrder === 'new' ? 'selected' : ''}>최신순</option><option value="old" ${artOrder === 'old' ? 'selected' : ''}>오래된순</option></select>`;
function bindArtOrder(repaint) {
  const el = $('#artOrder');
  if (el) el.onchange = (e) => { artOrder = e.target.value; try { localStorage.setItem('ccd.artOrder', artOrder); } catch {} repaint(); };
}
function artifactPreviewIssueBadge(it) {
  if (it?.previewIssue === 'missing-libreoffice') {
    return '<span class="badge warn art-issue-badge" title="LibreOffice를 설치하면 Hub에서 바로 미리볼 수 있습니다">LibreOffice 필요</span>';
  }
  if (it?.previewIssue === 'unsupported') {
    return '<span class="badge dormant art-issue-badge" title="브라우저 내장 미리보기를 지원하지 않는 형식입니다">미리보기 미지원</span>';
  }
  return '';
}
async function openArtifactFolder(filePath) {
  if (!filePath) return;
  try {
    const r = await api('/api/fs/open-dir', { method: 'POST', body: { path: filePath } });
    if (r?.error) throw new Error(r.error);
    toast('폴더에서 파일을 열었습니다');
  } catch (e) {
    toast(e.message || '폴더를 열지 못했습니다', 5000, 'danger');
  }
}
async function openArtifactNative(sid, termId, filePath) {
  if (!filePath) return;
  try {
    const r = await api('/api/artifacts/open-native', { method: 'POST', body: { session: sid || '', term: termId || '', path: filePath } });
    if (r?.error) throw new Error(r.error);
    toast('PC 기본 앱으로 파일을 열었습니다');
  } catch (e) {
    toast(e.message || '기본 앱으로 열지 못했습니다', 5000, 'danger');
  }
}
function artTimeline(pairs, card) { // pairs: [[item, index]]
  const dayOf = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const today = dayOf(Date.now()), yest = dayOf(today - 12 * 3600e3);
  const label = (t) => (t === today ? '오늘' : t === yest ? '어제'
    : new Date(t).toLocaleDateString((document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR'), { ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), month: 'long', day: 'numeric', weekday: 'short' }));
  const sorted = [...pairs].sort((a, b) => (artOrder === 'old' ? a[0].mtime - b[0].mtime : b[0].mtime - a[0].mtime));
  const groups = [];
  for (const p of sorted) {
    const t = dayOf(p[0].mtime);
    if (!groups.length || groups[groups.length - 1][0] !== t) groups.push([t, []]);
    groups[groups.length - 1][1].push(p);
  }
  return groups.map(([t, xs]) => `<div class="aday">${label(t)} <span class="empty">${xs.length}개</span></div><div class="agrid">${xs.map(card).join('')}</div>`).join('');
}
function artFolderGroups(pairs, card) {
  const sorted = [...pairs].sort((a, b) => (artOrder === 'old' ? a[0].mtime - b[0].mtime : b[0].mtime - a[0].mtime));
  const groups = new Map();
  for (const p of sorted) {
    const raw = String(p[0].path || '');
    const idx = Math.max(raw.lastIndexOf('\\'), raw.lastIndexOf('/'));
    const dir = idx > 0 ? raw.slice(0, idx) : '(루트)';
    const key = dir.toLowerCase();
    if (!groups.has(key)) groups.set(key, { dir, items: [] });
    groups.get(key).items.push(p);
  }
  const list = [...groups.values()].sort((a, b) => a.dir.localeCompare(b.dir, 'ko'));
  return list.map(({ dir, items }) => {
    const parts = dir.split(/[\\/]/).filter(Boolean);
    const shortDir = parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : dir;
    return `<div class="aday" title="${esc(dir)}">${ICO.folder || ''} <span>${esc(shortDir)}</span> <span class="empty">${items.length}개</span></div><div class="agrid">${items.map(card).join('')}</div>`;
  }).join('');
}
let activeArtCtxMenu = null;
function closeArtifactContextMenu() {
  if (!activeArtCtxMenu) return;
  activeArtCtxMenu.cleanup?.();
  activeArtCtxMenu.el.remove();
  activeArtCtxMenu = null;
}
// Sandboxed HTML has an opaque origin. Match its window and let the parent
// choose the artifact and actions, never the embedded document.
window.addEventListener('message', e => {
  const info = e.data;
  if (!['hub-preview-menu', 'hub-preview-dismiss'].includes(info?.type)) return;
  const frame = [...document.querySelectorAll('.artifact-html-surface iframe')].find(f => f.contentWindow === e.source);
  if (!frame || frame.closest('[inert]') || !frame.getClientRects().length) return;
  if (info.type === 'hub-preview-dismiss') return closeArtifactContextMenu();
  const { x, y } = info;
  if (![x, y].every(Number.isFinite) || x < 0 || y < 0 || x > frame.clientWidth || y > frame.clientHeight) return;
  const rect = frame.getBoundingClientRect();
  frame.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2,
    clientX: rect.left + x * rect.width / frame.offsetWidth,
    clientY: rect.top + y * rect.height / frame.offsetHeight,
  }));
});
function openArtifactContextMenu(x, y, entries, host = document.body, origin = null) {
  closeArtifactContextMenu();
  const menu = document.createElement('div');
  menu.className = 'art-ctx-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = entries.map((entry, idx) => (entry.divider
    ? '<div class="art-ctx-sep" role="separator"></div>'
    : `<button type="button" class="art-ctx-item${entry.danger ? ' danger' : ''}" role="menuitem" data-ctx-idx="${idx}">${entry.icon ? `<span class="art-ctx-ico">${entry.icon}</span>` : ''}<span>${esc(entry.label)}</span></button>`)).join('');
  host.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  const onPointerDown = (e) => { if (!menu.contains(e.target)) closeArtifactContextMenu(); };
  const onKeyDown = (e) => {
    const btns = [...menu.querySelectorAll('.art-ctx-item')];
    const cur = btns.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeArtifactContextMenu();
      if (origin?.isConnected) origin.focus?.({preventScroll:true});
    }
    else if (e.key === 'ArrowDown') { e.preventDefault(); btns[(cur + 1) % btns.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(cur - 1 + btns.length) % btns.length]?.focus(); }
  };
  const onScroll = event => {
    const source = event.target;
    if (source === window || source === document || !origin?.isConnected || source.contains?.(origin)) closeArtifactContextMenu();
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll);
  menu.onclick = (e) => {
    const btn = e.target.closest('[data-ctx-idx]');
    if (!btn) return;
    const item = entries[Number(btn.dataset.ctxIdx)];
    closeArtifactContextMenu();
    item?.action?.();
  };
  activeArtCtxMenu = {
    el: menu,
    cleanup() {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    },
  };
  menu.querySelector('.art-ctx-item')?.focus({preventScroll:true});
}
async function canLeaveArtifact(dialog) {
  return !dialog?.querySelector('iframe[data-office][data-unsaved]') ||
    await confirmHubMessage('아직 저장되지 않은 변경사항이 있습니다. 저장하지 않고 닫을까요?');
}
function buildArtifactContextEntries(item, { sid = '', termId = '', itemUrl = '', target = null, dialog = null, onPreview = null, onHide = null, refresh = null } = {}) {
  const filePath = item.abs || item.path || '';
  const url = itemUrl || (sid || termId ? artUrl(sid, item.path, termId) : '');
  const deviceActions = artifactDeviceActions(item, sid, termId, url);
  return [
    ...(onPreview ? [{ label: '미리보기 열기', icon: ICO.eye || '', action: onPreview }] : []),
    ...deviceActions.filter(a => a.onClick).map(a => ({label:a.label, icon:a.icon, action:a.onClick})),
    ...(url ? (window.HubPlugins?.artifactActions?.(item) || []).map(app => ({
      label: app.label, icon: '⇆', action: async () => {
        if (!await canLeaveArtifact(dialog)) return;
        dialog?.close();
        try { await app.open(item, url, refresh); }
        catch { toast('연결된 앱을 열 수 없습니다.', 4000, 'danger'); }
      }
    })) : []),
    ...(!onHubFileHost() && url ? [{ label: '다운로드', icon: ICO.download || '', action: () => {
      const a = document.createElement('a');
      a.href = `${url}&dl=1`;
      a.download = item.name || '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } }] : []),
    ...(filePath ? [{ label: '경로 복사', icon: ICO.copy || '', action: () => copyText(filePath) }] : []),
    { divider: true },
    ...(window.HUB_ADDONS?.isDriveConnected?.() ? [{ label: 'Google Drive에 업로드', icon: ICO.upload || '', action: () => dialog ? $('#avDrive', dialog).click() : uploadArtifactToDrive(item, { sid, termId }) }] : []),
    ...(filePath ? [{ label: '세션에 보내기', icon: ICO.arrowUpRight || '', action: () => dialog ? $('#avSend', dialog).click() : sendPathDialog(filePath) }] : []),
    ...(target ? [{ label: '이 결과에 질문', icon: ICO.chat || '', action: () => dialog ? $('[data-av-ask]', dialog).click() : askArtifactQuestion([item], target) }] : []),
    ...(onHide ? [{ divider: true }, { label: '목록에서 숨기기', icon: ICO.close || '', danger: true, action: onHide }] : []),
  ];
}
function artifactPreviewUrl(url) {
  const preview = new URL(url, location.href);
  preview.searchParams.set('hub_menu', '1');
  if (window.isTauriHost?.()) preview.searchParams.set('hub_ext', '1');
  return preview.href;
}
window.ACH_ARTIFACT_MENU = {
  open: openArtifactContextMenu,
  buildEntries: buildArtifactContextEntries,
  openFolder: openArtifactFolder,
  openNative: openArtifactNative,
};
async function renderArtifacts(sid, gen, termId = '', host = $('#view'), source = null) {
  if (!host) return;
  host.innerHTML = '<div class="empty" style="padding:20px">산출물 찾는 중…</div>';
  const filterKey = `art-view:${sid || 'term:' + termId}`;
  let {query = '', showCards = false, artShowAll = false, pinnedOnly = false} = ChatFeed.position(filterKey) || {};
  let optionsOpen = false, snapshot = null, paintId = 0;
  let selecting = false;
  const selected = new Set();
  const target = artifactChatTarget();
  const paint = async (fresh = false, transition = false) => {
    const seq = ++paintId;
    const url = `/api/artifacts?session=${encodeURIComponent(sid || '')}${termId ? `&term=${encodeURIComponent(termId)}` : ''}&details=1`;
    const r = snapshot && !fresh ? snapshot : await api(url + (fresh ? '&fresh=1' : ''),{requireOk:true}).catch((e) => ({ error: e.message }));
    if (seq !== paintId || gen !== viewGen || !host.isConnected) return;
    if (r.error) {
      if (snapshot) return toast(r.error,5000,'danger');
      host.innerHTML = `<div class="err">${esc(r.error)} <button class="btn-sm">다시 확인</button></div>`;
      $('button',host).onclick = () => paint(true);
      return;
    }
    snapshot = r;
    const active = host.contains(document.activeElement) ? document.activeElement : null;
    const top = $('.session-artifacts',host)?.scrollTop || 0;
    const all = r.items || [];
    const available = new Set(all.map(item => item.path));
    for (const file of selected) if (!available.has(file)) selected.delete(file);
    const mainCount = all.filter((x) => x.main).length;
    const items = artShowAll ? all : all.filter((x) => x.main);
    const card = ([it, i]) => {
      const location = String(it.path || '').split(/[\\/]/).slice(0, -1).filter(Boolean).slice(-2).join('/');
      const issueBadge = artifactPreviewIssueBadge(it);
      const stamp = ms => new Date(ms).toLocaleString(uiLocale());
      const history = state.sel.kind === 'recent';
      const found = it.source === 'pinned';
      const later = it.linkedAt && it.mtime > it.linkedAt + 1000;
      const thumb = it.kind === 'image';
      const timeInfo = history ? `<span class="art-stamp">${it.linkedAt ? `${found ? '지정' : '기록 연결'} ${esc(stamp(it.linkedAt))}` : '기록 연결 시각 미제공'}</span>
        <span class="art-stamp">현재 파일 수정 ${esc(stamp(it.mtime))}${later ? ' · 연결 후 변경' : ''}</span>` : '';
      return `<div class="acard${thumb ? '' : ' art-compact'}" data-ai="${i}">
        ${target ? `<input class="artifact-select" type="checkbox" data-art-choose aria-label="${esc(it.title || it.name)} 선택"${selecting ? '' : ' hidden'}${selected.has(it.path) ? ' checked' : ''}>` : ''}
        <button class="artifact-open" type="button">
          <span class="athumb">${thumb ? `<img loading="lazy" src="${artUrl(sid, it.path, termId)}" alt="">` : `<span>${ART_ICON[it.kind] || ART_ICON.file}</span>`}</span>
          <span class="ameta"><b title="${esc(it.path)}">${esc(it.title || it.name)}</b>
            <span class="artifact-location" title="${esc(it.path)}">${esc(location)}</span>
            <span class="ums"><span class="art-origin">${found ? '★ 지정' : '◇ 자동'}</span> · ${esc(it.ext.toUpperCase())} · ${fmtSize(it.size)}${history ? '' : ' · ' + relTime(it.mtime)}${issueBadge ? ` ${issueBadge}` : ''}</span>
            ${timeInfo}
          </span>
        </button>
      </div>`;

    };
    const optionTitle = [artGroup === 'folder' ? '폴더별' : '날짜별', artOrder === 'old' ? '오래된순' : '최신순', showCards ? '카드' : '목록', pinnedOnly ? '지정만' : ''].filter(Boolean).join(' · ');
    const missing = r.missing || [];
    const toolbar = `<section class="art-tools" aria-label="산출물 도구">
      <div class="art-line" data-art-standard>
        <div class="seg" role="tablist" data-keyboard-tabs aria-label="산출물 범위">
          <button data-art-scope="main" role="tab" aria-selected="${!artShowAll}" tabindex="${artShowAll ? -1 : 0}" class="${!artShowAll ? 'on' : ''}">주요 산출물 <span class="seg-cnt">${mainCount}</span></button>
          <button data-art-scope="all" role="tab" aria-selected="${artShowAll}" tabindex="${artShowAll ? 0 : -1}" class="${artShowAll ? 'on' : ''}">전체 파일 <span class="seg-cnt">${all.length}</span></button>
        </div>
        <button id="artAdd" class="btn-sm" aria-label="산출물 지정">${ICO.plus} <span class="art-label">산출물 </span>지정</button>
      </div>
      ${target && all.length ? `<div class="art-line" data-select-bar hidden>
        <button type="button" class="btn-sm" data-art-cancel>취소</button>
        <span data-art-count role="status"></span>
        <button type="button" class="primary btn-sm" data-art-ask>선택한 결과에 질문</button>
        <button type="button" class="btn-sm" data-art-all>표시된 결과 모두 선택</button>
      </div>` : ''}
      <div class="art-line">
        <input id="artSearch" class="btn-sm" type="search" aria-label="파일명 · 폴더 · 형식 검색" placeholder="파일명 · 폴더 · 형식" value="${esc(query)}">
        <button type="button" class="btn-sm" id="artOptions" aria-controls="artOptionsBar" aria-expanded="${optionsOpen}">표시 옵션</button>
        ${target && all.length ? '<button type="button" class="btn-sm" data-art-select>결과 선택</button>' : ''}
      </div>
      <div id="artOptionsBar" class="art-line"${optionsOpen ? '' : ' hidden'}>
        <button class="btn-sm" type="button" id="artGroupBtn" aria-pressed="${artGroup === 'folder'}">${artGroup === 'folder' ? '묶기 · 폴더별' : '묶기 · 날짜별'}</button>
        <button class="btn-sm" type="button" id="artLayout" aria-pressed="${showCards}">카드 보기</button>
        ${artOrderSel()}
        <label><input type="checkbox" id="artPinned"${pinnedOnly ? ' checked' : ''}> 지정만</label>
      </div>
      <div class="art-line art-summary"><span data-art-summary>${optionTitle}</span><span data-art-matches></span>
        <button type="button" class="ghost btn-sm" data-art-refresh aria-label="파일 다시 확인" title="파일 다시 확인">${ICO.refresh}</button>
      </div>
    </section>`;
    const lost = missing.length ? `<details class="art-missing"><summary>원래 경로에서 확인할 수 없음 · ${missing.length}</summary>
      <p>이동·삭제했거나 대화에서 경로만 언급한 파일일 수 있습니다.</p>
      ${missing.map((item,i) => `<div class="art-line"><code>${esc(item.path)}</code><button class="btn-sm" type="button" data-art-find="${i}">다시 찾기</button></div>`).join('')}</details>` : '';
    const origin = source ? `<p class="console-art"><b>대화 산출물 · ${esc(source.name)}</b> · ${esc(source.cwd || '기준 폴더 미확인')}</p>` : '';
    host.innerHTML = `${origin}${toolbar}${lost}
      <div class="rwrap session-artifacts${showCards ? '' : ' artifact-list'}">
      ${items.length ? (artGroup === 'folder' ? artFolderGroups : artTimeline)(items.map((it, i) => [it, i]), card) : `<div class="h-empty-card" style="margin-top:8px"><b>아직 등록된 산출물이 없습니다</b><span class="ums" style="margin:0;max-width:460px">코드와 설정 파일은 전체 파일에서 확인하세요. 결과로 표시할 파일은 직접 지정할 수 있습니다.</span><button type="button" class="primary btn-sm" id="artEmptyAdd" style="margin-top:6px">${ICO.plus} 산출물 지정</button></div>`}</div>`;
    bindArtOrder(paint);
    const selectResults = $('[data-art-select]', host);
    const askSelected = $('[data-art-ask]', host);
    const selectAll = $('[data-art-all]', host);
    const syncSelection = () => {
      if (!askSelected) return;
      selectResults.hidden = selecting;
      $('[data-art-standard]',host).hidden = selecting;
      $('[data-select-bar]',host).hidden = !selecting;
      askSelected.disabled = !selected.size;
      const visible = [...host.querySelectorAll('[data-ai]:not([hidden])')].map(row => items[Number(row.dataset.ai)].path);
      const hidden = selected.size - visible.filter(path => selected.has(path)).length;
      $('[data-art-count]',host).textContent = `선택 ${selected.size}개` + (hidden ? ` · 숨김 ${hidden}개` : '');
      selectAll.disabled = !visible.length;
      selectAll.textContent = `표시된 ${visible.length}개 모두 선택`;
      host.querySelectorAll('[data-art-choose]').forEach((box) => {
        box.hidden = !selecting;
        box.checked = selected.has(items[Number(box.closest('[data-ai]').dataset.ai)].path);
      });
    };
    if (selectResults) {
      const cancel = $('[data-art-cancel]',host);
      selectResults.onclick = () => {
        selecting = true; syncSelection(); cancel.focus();
        window.hubStyleFx?.reveal?.($('[data-select-bar]',host),':scope > *');
      };
      cancel.onclick = () => { selecting = false; selected.clear(); syncSelection(); selectResults.focus(); };
      askSelected.onclick = () => {
        if (askArtifactQuestion(all.filter(item => selected.has(item.path)), target)) {
          selecting = false;
          selected.clear();
          syncSelection();
        }
      };
      selectAll.onclick = () => {
        host.querySelectorAll('[data-ai]:not([hidden])').forEach(row => selected.add(items[Number(row.dataset.ai)].path));
        syncSelection();
        window.hubStyleFx?.feedback?.($('[data-art-count]',host),'count');
      };
      host.querySelectorAll('[data-art-choose]').forEach((box) => {
        box.onchange = () => {
          const file = items[Number(box.closest('[data-ai]').dataset.ai)].path;
          if (box.checked) selected.add(file);
          else selected.delete(file);
          syncSelection();
          window.hubStyleFx?.feedback?.($('[data-art-count]',host),'count');
        };
      });
      syncSelection();
    }
    const filterRows = () => {
      const keywords = termsOf(query);
      const rows = [...host.querySelectorAll('[data-ai]')];
      for (const row of rows) {
        const { title, name, path, ext } = items[Number(row.dataset.ai)];
        const label = [title, name, path, ext].join(' ').toLowerCase();
        row.hidden = (pinnedOnly && items[Number(row.dataset.ai)].source !== 'pinned') || !keywords.every((term) => label.includes(term));
      }
      for (const heading of host.querySelectorAll('.session-artifacts .aday')) {
        const count = heading.nextElementSibling.querySelectorAll('[data-ai]:not([hidden])').length;
        heading.nextElementSibling.hidden = heading.hidden = !count;
        $('.empty',heading).textContent = `${count}개`;
      }
      $('[data-art-matches]',host).textContent = `${rows.filter(row => !row.hidden).length} / ${rows.length}`;
      ChatFeed.remember(filterKey, {query, showCards, artShowAll, pinnedOnly});
      syncSelection();
      $('#artNoMatch', host).hidden = !rows.length || rows.some((row) => !row.hidden);
    };
    $('.session-artifacts', host).insertAdjacentHTML('beforeend', '<p id="artNoMatch" class="empty" hidden>일치하는 파일이 없습니다</p>');
    $('#artSearch', host).oninput = (e) => { query = e.target.value; filterRows();
      if (!e.isComposing) window.hubStyleFx?.reveal?.($('.session-artifacts',host),'[data-ai]:not([hidden])',0,140); };
    $('#artGroupBtn', host).onclick = (e) => {
      artGroup = artGroup === 'folder' ? 'time' : 'folder';
      try { localStorage.setItem('ccd.artGroup', artGroup); } catch {}
      e.currentTarget.setAttribute('aria-pressed', String(artGroup === 'folder'));
      paint(false,true);
    };
    $('#artLayout', host).onclick = () => { showCards = !showCards; paint(false,true); };
    $('#artOptions', host).onclick = (e) => {
      optionsOpen = !optionsOpen;
      e.currentTarget.setAttribute('aria-expanded',String(optionsOpen));
      $('#artOptionsBar', host).hidden = !optionsOpen;
      if (optionsOpen) window.hubStyleFx?.reveal?.($('#artOptionsBar',host),':scope > *');
    };
    $('#artPinned', host).onchange = e => { pinnedOnly = e.target.checked; paint(false,true); };
    $('[data-art-refresh]',host).onclick = () => paint(true);
    filterRows();
    const results = $('.session-artifacts',host);
    results.scrollTop = top;
    if (fresh || transition) window.hubStyleFx?.reveal?.(results,'[data-ai]:not([hidden])',showCards ? 1 : -1);
    if (active?.id) document.getElementById(active.id)?.focus({preventScroll:true});
    if (active?.dataset.artScope) $('[data-art-scope][aria-selected=true]',host)?.focus();
    host.querySelectorAll('[data-art-scope]').forEach((b) => (b.onclick = () => { artShowAll = b.dataset.artScope === 'all'; paint(false,true); }));
    const add = item => addArtifactDialog(sid, () => paint(true), '', {termId, find:item?.name,replacePin:item?.pinId});
    host.querySelectorAll('#artAdd,#artEmptyAdd').forEach(b => b.onclick = () => add());
    host.querySelectorAll('[data-art-find]').forEach(b => b.onclick = () => add(missing[Number(b.dataset.artFind)]));
    const hideArtifactItem = async (item, btn = null) => {
      if (!item) return;
      if (btn) btn.disabled = true;
      try {
        const r = await api('/api/artifacts/hide', { method: 'POST', body: { session: sid, term: termId, path: item.path } });
        if (r.error) throw new Error(r.error);
        await paint(true);
      } catch (err) { toast(err.message, 5000, 'danger'); }
      finally { if (btn) btn.disabled = false; }
    };
    host.querySelectorAll('[data-ai]').forEach((el) => {
      el.onclick = (e) => {
        if (e.target.closest('[data-art-choose]')) return;
        if (selecting) return $('[data-art-choose]', el).click();
        const item = items[Number(el.dataset.ai)];
        openArtifact(sid, item, artUrl(sid, item.path, termId), target);
      };
      el.oncontextmenu = (e) => {
        e.preventDefault();
        const item = items[Number(el.dataset.ai)];
        if (!item) return;
        const itemUrl = artUrl(sid, item.path, termId);
        openArtifactContextMenu(e.clientX, e.clientY, buildArtifactContextEntries(item, {
          sid,
          termId,
          itemUrl,
          target,
          onPreview: () => openArtifact(sid, item, itemUrl, target),
          onHide: () => hideArtifactItem(item),
          refresh: () => paint(true),
        }), document.body, el);
      };
    });
  };
  paint();
}
async function uploadArtifactToDrive(item, { btn, sid, termId, drawerOptions = {} } = {}) {
  const t = (state.terms || []).find((x) => String(x.id) === String(termId))
    || (state.recent || []).find((x) => x.sessionId === sid);
  const folderName = (t?.cwd ? base(t.cwd) : '') || t?.title || 'Session';
  const tryUpload = async () => {
    if (btn) btn.disabled = true;
    try {
      const r = await actionFetch('/api/drive/upload', {
        method: 'POST',
        headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
        body: JSON.stringify({ path: item.path, folderName, title: item.name || item.title }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        toast(`Drive 업로드 완료: ${j.name || item.name}${j.updated ? ' (업데이트됨)' : ''}`);
        return true;
      }
      if (j.code === 'NOT_CONNECTED' || j.code === 'NOT_CONFIGURED') {
        const authRes = j.code === 'NOT_CONNECTED' ? await api('/api/drive/auth').catch((err) => ({ error: err.message })) : null;
        const authUrl = authRes?.url || '';
        const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
        const d = openDrawer({
          title: 'Google Drive 연결',
          bodyHTML: j.code === 'NOT_CONFIGURED'
            ? `<p>Google OAuth 클라이언트 파일이 필요합니다.</p><p class="ums"><code>hub/data/secrets/google-oauth-client.json</code> 파일을 설정한 뒤 다시 시도하세요 (Google 캘린더와 동일).</p>`
            : `<p>선택한 산출물을 Google Drive의 <b>Agent CLI Hub</b> 폴더에 올리려면 먼저 Google 계정을 연결하세요.</p>
               ${isLocal ? '' : '<p class="ums">구글 로그인 후 돌아오는 주소가 이 PC(127.0.0.1)라서, 이 PC 브라우저에서 연결하거나 로그인 후 실패한 주소창 URL을 아래에 붙여넣으세요.</p>'}
               ${authRes?.error ? `<p class="err">${esc(authRes.error)}</p>` : ''}
               <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
                 ${authUrl ? `<a class="btnlike primary" id="gdAuthBtn" href="${esc(authUrl)}" target="_blank" rel="noopener noreferrer">Google Drive 연결</a>` : '<button type="button" class="primary" id="gdAuthBtn">Google Drive 연결</button>'}
                 ${authUrl ? '<button type="button" id="gdCopyUrlBtn">로그인 URL 복사</button>' : ''}
                 <button type="button" id="gdRetryBtn">연결 완료 후 다시 업로드</button>
               </div>
               ${isLocal ? '' : `<div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">
                 <input id="gdCallbackUrl" style="flex:1;min-width:180px" placeholder="원격 로그인 후 127.0.0.1 콜백 URL 붙여넣기">
                 <button type="button" id="gdExchangeBtn">URL로 연결 완료</button>
               </div>`}`,
          footerHTML: '<button data-drw-close>닫기</button>',
          width: 440,
          ...drawerOptions,
        });
        const authBtn = $('#gdAuthBtn', d);
        if (authBtn && authBtn.tagName === 'BUTTON') authBtn.onclick = async () => {
          authBtn.disabled = true;
          try {
            const ar = await api('/api/drive/auth');
            if (ar.error) throw new Error(ar.error);
            if (ar.url) window.open(ar.url, '_blank', 'noopener,noreferrer');
          } catch (err) { toast(err.message, 5000, 'danger'); }
          finally { authBtn.disabled = false; }
        };
        else if (authBtn) authBtn.onclick = () => {
          toast('브라우저에서 Google 로그인을 완료한 뒤 돌아오세요.', 4000);
        };
        const copyBtn = $('#gdCopyUrlBtn', d);
        if (copyBtn && authUrl) copyBtn.onclick = async () => {
          try {
            await window.writeHubClipboard(authUrl, copyBtn);
            toast('로그인 주소를 클립보드에 복사했습니다.');
          } catch {
            toast('주소 복사에 실패했습니다.', 4000, 'danger');
          }
        };
        const exBtn = $('#gdExchangeBtn', d);
        const cbInput = $('#gdCallbackUrl', d);
        if (exBtn) exBtn.onclick = async () => {
          const cb = cbInput?.value?.trim();
          if (!cb) return toast('복사한 콜백 URL을 붙여넣어 주세요.', 3500, 'danger');
          exBtn.disabled = true;
          try {
            const er = await api('/api/drive/exchange', { method: 'POST', body: { callbackUrl: cb } });
            if (er.error) throw new Error(er.error);
            d.close();
            await tryUpload();
          } catch (err) { toast(err.message, 5000, 'danger'); }
          finally { exBtn.disabled = false; }
        };
        if (cbInput && exBtn) cbInput.onkeydown = (ev) => {
          if (ev.isComposing || ev.keyCode === 229) return;
          if (ev.key === 'Enter') { ev.preventDefault(); exBtn.click(); }
        };
        const retryBtn = $('#gdRetryBtn', d);
        if (retryBtn) retryBtn.onclick = async () => {
          d.close();
          await tryUpload();
        };
        return false;
      }
      throw new Error(j.error || `HTTP ${r.status}`);
    } catch (err) {
      toast(err.message, 5000, 'danger');
      return false;
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  return tryUpload();
}

function addArtifactDialog(sid, done, initialPath = '', {termId, find,replacePin} = {}) {
  const term = termId ?? (state.sel.kind === 'term' ? state.sel.id : '');
  const body = `${initialPath ? '<p>경로를 확인하고 이 세션의 산출물에 등록하면 파일을 미리 볼 수 있습니다.</p>' : ''}
    <label for="apPath">파일 경로</label>
    <div class="art-line"><input id="apPath" placeholder="파일을 선택하거나 여기에 끌어놓으세요"><button id="apPick">파일 찾기</button></div>
    <label>이름 (선택)<br><input id="apTitle" style="width:100%" placeholder="파일명 사용"></label>
    <p class="ums" id="apSummary" role="status"></p>`;
  let timer;
  const d = openDrawer({ title: '산출물 지정', bodyHTML: body, footerHTML: `<button data-drw-close>취소</button><button class="primary" id="apOk" disabled>${initialPath ? '등록 후 미리보기' : '추가'}</button>`, width: 440, onClose:()=>clearTimeout(timer) });
  const input = $('#apPath', d), button = $('#apOk',d), status = $('#apSummary',d);
  if(replacePin) {
    button.textContent='다시 연결';
    input.placeholder=find || input.placeholder;
  }
  const change = (file) => {
    clearTimeout(timer);
    if (file !== input.value) input.value = file;
    const path = file.trim().replace(/^"|"$/g, '');
    button.disabled = true;
    status.textContent = path ? '파일 확인 중…' : '';
    $('#apTitle',d).placeholder = path ? base(path) : '파일명 사용';
    if (!path) return;
    timer = setTimeout(async () => {
      const valid = () => input.value === file && d.isConnected;
      try {
        const r = await api('/api/artifacts/check',{method:'POST',body:{session:sid,term,path},requireOk:true});
        if (!valid()) return;
        status.textContent = r.ok ? `${fmtSize(r.size)} · ${r.path}` : path;
        button.disabled = false;
      } catch(e) {
        if (!valid()) return;
        button.disabled = e.status !== 404;
        status.textContent = e.status === 404 ? '추가할 때 파일을 확인합니다.' : e.message;
      }
    },250);
  };
  input.oninput = () => change(input.value);
  attachFileInput($('.drw-body', d), null, null, { onPaths: ([path]) => change(path) });
  const pick = $('#apPick',d);
  pick.onclick = () => {
    const cwd = recentSession(sid)?.cwd || (!replacePin && (currentViewCwd() || fileSearchWorkspaces()[0]));
    const search = fileCwd => openCommandPalette(find || '', {fileOnly:true, fileCwd, openFile:(file,line,folder) => {
      const sep = folder.includes('\\') ? '\\' : '/';
      change(/^(?:[a-z]:[\\/]|[\\/])/i.test(file) ? file : folder.replace(/[\\/]$/,'') + sep + file.replace(/[\\/]/g,sep));
      $('#apTitle',d).focus();
    }});
    if (cwd) search(cwd);
    else openFolderPickerDialog('',search);
  };
  change(initialPath);
  pick.focus();
  if (find) pick.click();
  button.onclick = async () => {
    button.disabled = true;
    input.disabled = pick.disabled = true;
    try {
      const r = await api('/api/artifacts/add', { method:'POST', requireOk:true, body: { session: sid, term, replacePin, path:input.value.trim(), title:$('#apTitle',d).value.trim() || undefined } });
      if (r.error) throw new Error(r.error);
      d.close(); toast(replacePin?'산출물을 다시 연결했습니다.':'산출물로 지정했습니다'); await done?.(r.path);
    } catch (er) { status.textContent = er.message; }
    finally { input.disabled = button.disabled = pick.disabled = false; }
  };
}
function floorplanDiagramUrl(id, format = 'html') {
  return '/api/projects/floorplan/diagram?' + new URLSearchParams({ id, format, t: TOKEN });
}

function bindFloorplanDiagramSource(dialog, diagramId) {
  const frame = $('iframe', dialog);
  const box = $('.aview', dialog);
  const listener = new AbortController();
  let busy = false;
  dialog.addEventListener('close', () => listener.abort(), { once: true });
  window.addEventListener('message', async event => {
    const { type, node } = event.data || {};
    if (event.source !== frame?.contentWindow || type !== 'hub-diagram-source' ||
        typeof node !== 'string' || !/^node-[0-9a-f]{16}$/.test(node) || busy) return;
    busy = true;
    try {
      const params = new URLSearchParams({ id: diagramId, format: 'source', node });
      const source = await api('/api/projects/floorplan/diagram?' + params, { requireOk: true });
      if (!dialog.open) return;
      const snippet = source.lines.map((line, i) => {
        const n = source.first + i;
        const row = `${n}  ${esc(line)}`;
        return n === source.line ? `<mark>${row}</mark>` : row;
      }).join('\n');
      openDrawer({
        title: `${source.path}:${source.line}`, parent: dialog, focus: true, width: 760,
        bodyHTML: snippet ? `<pre class="mdpre"><code>${snippet}</code></pre>`
          : '<p>이 파일의 코드 일부를 표시할 수 없습니다.</p>',
        footerHTML: '<button type="button" data-drw-close>닫기</button>',
        onClose: () => { box.inert = false; busy = false; frame.focus(); },
      });
      box.inert = true;
      dialog.append($('[data-av-edge=end]', dialog));
    } catch (error) {
      busy = false;
      toast(error.message, 5000, 'danger');
    }
  }, { signal: listener.signal });
}

function renderArtifactUnavailable(body, { badgeClass = 'warn', badgeText, title, detail, actions = [] }) {
  body.innerHTML = `<div class="h-empty-card art-unavail-card">
    ${badgeText ? `<span class="badge ${esc(badgeClass)}">${esc(badgeText)}</span>` : ''}
    <b>${esc(title)}</b>
    <span class="ums" style="margin:0;max-width:520px">${esc(detail)}</span>
    <div class="row art-unavail-actions" style="gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px"></div>
  </div>`;
  if (!actions.length) { $('.art-unavail-actions', body).remove(); return; }
  const row = $('.art-unavail-actions', body);
  for (const act of actions) {
    if (act.href) {
      const a = document.createElement('a');
      a.className = `btnlike btn-sm${act.primary ? ' primary' : ''}`;
      a.href = act.href;
      if (act.download) a.setAttribute('download', act.download);
      else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.textContent = act.label;
      row.appendChild(a);
    } else {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-sm${act.primary ? ' primary' : ''}`;
      b.textContent = act.label;
      b.onclick = act.onClick;
      row.appendChild(b);
    }
  }
}

const AV_DRAG_HINT = '끌어서 바탕화면·다른 프로그램·다른 채팅에 놓을 수 있습니다';
async function openArtifact(sid, it, url = artUrl(sid, it.path), target = sid ? artifactChatTarget() : null, edit = false) {
  const reviewable = canReviewArtifactArea(it);
  const reviewSource = target || (reviewable && artifactChatTarget());
  const diagramId = it.kind === 'html' && /[\\/]floorplan-diagrams[\\/]([0-9a-f-]{36})[\\/]architecture\.html$/i.exec(it.path)?.[1];
  const filePath = it.abs || it.path || '';
  let termId = '';
  try { termId = new URL(url, location.origin).searchParams.get('term') || ''; } catch {}
  const deviceActions = artifactDeviceActions(it, sid, termId, url);
  const d = document.createElement('dialog');
  d.className = 'dlg artifact-preview';
  if (diagramId) d.classList.add('floorplan-diagram-preview');
  d.setAttribute('aria-labelledby', 'avTitle');
  d.innerHTML = `<span class="sr-only" tabindex="0" data-av-edge="start"></span>
    <div class="box wide aview"><div class="row avhead artifact-preview-head"><b id="avTitle" class="av-drag" draggable="true" data-apath="${esc(it.path)}"${sid ? ` data-asid="${esc(sid)}"` : ''} title="${esc(it.path)} — ${esc(AV_DRAG_HINT)}">${ART_ICON[it.kind] || ''} ${esc(it.title || it.name)}</b>
      ${reviewable ? '<span class="ums" data-av-status aria-live="polite">불러오는 중…</span>' : ''}
      <button type="button" class="ghost icon-btn btn-sm" id="avClose" autofocus aria-label="닫기">${ICO.close}</button></div>
    <div class="art-line av-primary">
        ${deviceActions.map(a => a.href
          ? `<a class="btnlike btn-sm" href="${esc(a.href)}" download="${esc(a.download)}">${a.label}</a>`
          : `<button type="button" class="btn-sm" id="${a.id}">${a.label}</button>`).join('')}
      ${target ? '<button type="button" class="btn-sm" data-av-ask aria-label="이 결과에 질문"><span>이 결과에 </span>질문</button>' : ''}
      ${reviewable ? '<button type="button" class="btn-sm" data-av-review>영역 코멘트</button>' : ''}
      <button type="button" class="btn-sm" data-av-more aria-controls="avExtra" aria-expanded="false">더보기</button>
    </div>
    <div id="avExtra" hidden>
      <div class="art-line"><strong>파일</strong>
        ${filePath ? '<button type="button" class="btn-sm" data-av-copy>경로 복사</button>' : ''}
        ${it.kind && it.kind !== 'file' ? `<a class="btnlike btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${ICO.external} 새 탭</a>` : ''}
        ${window.hubConvert?.accepts(it) ? '<button type="button" class="btn-sm" id="avConvert">F_Converter</button>' : ''}
        ${diagramId && !onHubFileHost() ? `<a class="btnlike btn-sm" href="${esc(floorplanDiagramUrl(diagramId, 'svg'))}&amp;dl=1" download="architecture.svg">SVG 다운로드</a>` : ''}
        ${reviewable ? '<button type="button" class="btn-sm" data-av-refresh>새로고침</button>' : ''}
      </div>
      <div class="art-line"><strong>전달</strong>
        <button type="button" class="btn-sm" id="avDrive" data-addon-gate="gdrive"${window.HUB_ADDONS?.isDriveConnected?.() ? '' : ' hidden'}>${ICO.upload} Google Drive에 업로드</button>
        <button type="button" class="btn-sm" id="avSend">${ICO.arrowUpRight} 세션 선택 후 전송</button>
      </div>
      ${reviewable ? `<div class="art-line"><strong>검토</strong>
        ${artifactReviewApi(url) ? '<button type="button" class="btn-sm" data-av-review-history>코멘트 이력</button>' : ''}
        ${it.kind === 'html' && navigator.mediaDevices?.getDisplayMedia ? '<button type="button" class="btn-sm" data-av-capture>실제 화면 코멘트</button>' : ''}
      </div>` : ''}
      <div class="ums mono">${esc(filePath)} · ${fmtSize(it.size)}</div>
      <div class="ums">${it.createdAt ? `파일 생성 ${esc(new Date(it.createdAt).toLocaleString())} · ` : ''}${it.mtime ? `수정 ${esc(new Date(it.mtime).toLocaleString())}` : ''}</div>
    </div>
    <div data-av-review-slot></div>
    <div id="avBody" class="avbody" tabindex="0" role="region" aria-label="미리보기 내용">불러오는 중…</div></div>
    <span class="sr-only" tabindex="0" data-av-edge="end"></span>`;
  const box = $('.aview', d);
  const send = $('#avSend', d);
  const more = $('[data-av-more]',d), extra = $('#avExtra',d);
  more.onclick = () => {
    extra.hidden = !extra.hidden;
    if (!extra.hidden) window.hubStyleFx?.reveal?.(extra,':scope > *');
    more.setAttribute('aria-expanded',String(!extra.hidden));
  };
  d.addEventListener('cancel', e => {
    if (!extra.hidden && !box.inert) { e.preventDefault(); more.click(); more.focus(); }
    else if (!box.inert && d.querySelector('iframe[data-office][data-unsaved]')) {
      e.preventDefault();
      canLeaveArtifact(d).then(ok=>{if(ok && d.open)d.close();});
    }
  });
  const body = $('#avBody', d);
  const end = $('[data-av-edge=end]', d);
  d.addEventListener('focusin', e => {
    const edge = e.target.dataset.avEdge;
    if (!edge) return;
    const controls = [...(box.inert ? $('.drw-panel', d) : box).querySelectorAll(
      'a[href], button, input, select, textarea, iframe, audio[controls], video[controls], [tabindex="0"]'
    )].filter(el => !el.matches(':disabled, [tabindex="-1"]') && el.getClientRects().length);
    (edge === 'start' ? controls.at(-1) : controls[0])?.focus();
  });
  document.body.appendChild(d);
  d.onclose = () => {
    if (d.contains(activeArtCtxMenu?.el || null)) closeArtifactContextMenu();
    d.remove();
  };
  box.oncontextmenu = (e) => {
    if (e.target.closest('input, textarea, select')) return;
    e.preventDefault();
    openArtifactContextMenu(e.clientX, e.clientY, buildArtifactContextEntries(it, { sid, termId, itemUrl: url, target, dialog: d }), d, e.target);
  };
  d.onclick = async (e) => {
    if ((e.target === d || e.target.closest('#avClose,#avConvert,[data-av-ask]')) && !await canLeaveArtifact(d)) return;
    if (e.target.closest('[data-av-copy]')) copyText(filePath, e.target.closest('[data-av-copy]'));
    if (e.target === d || e.target.closest('#avClose')) d.close();
    if (e.target.closest('#avConvert')) { d.close(); window.hubConvert.open(it, url); }
    if (e.target.closest('#avOpenNative')) openArtifactNative(sid, termId, filePath);
    if (e.target.closest('#avOpenDir')) openArtifactFolder(filePath);
    if (e.target.closest('[data-av-ask]')) {
      d.close();
      askArtifactQuestion([it], target);
    }
    if (e.target.closest('#avDrive')) {
      const drvBtn = e.target.closest('#avDrive');
      uploadArtifactToDrive(it, {
        btn: drvBtn,
        sid,
        drawerOptions: { parent: d, focus: true, onClose: () => { box.inert = false; drvBtn.focus(); } },
      });
      if ($('.drw-backdrop', d)) {
        box.inert = true;
        d.append(end);
      }
    }
    if (e.target.closest('#avSend')) {
      sendPathDialog(it.abs || it.path, { parent: d, focus: true, onClose: () => { box.inert = false; send.focus(); } });
      box.inert = true;
      d.append(end);
    }
  };
  d.showModal();
  window.hubStyleFx?.reveal?.(box,'.avhead,.av-primary,#avBody',1);
  if (edit && it.ext === 'pdf' && window.openOfficeSheet) return window.openOfficeSheet(body,url,it);
  if (/^(csv|tsv|xlsx|docx|pptx|hwpx?|mmd|mermaid|jsonl?|ya?ml|xml|ipynb|sqlite3?|db|zip|epub|ods)$/i.test(it.ext) && window.openOfficeSheet) return window.openOfficeSheet(body,url,it);
  if (it.kind === 'video') body.innerHTML = `<video controls autoplay playsinline src="${url}" style="max-width:100%;max-height:72vh;background:#000"></video>`;
  else if (it.kind === 'audio') body.innerHTML = `<audio controls autoplay src="${url}" style="width:100%"></audio>`;
  else if (it.kind === 'image') body.innerHTML = `<img src="${url}" style="max-width:100%;max-height:74vh;object-fit:contain">`;
  else if (it.kind === 'pdf' || it.kind === 'html') {
    const frameUrl = it.kind === 'html' ? artifactPreviewUrl(url) : url;
    const frame = `<iframe title="${esc(it.name || base(it.path))}" src="${frameUrl}" style="width:100%;height:74vh;border:0;background:#fff"${it.kind === 'html' ? ' sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"' : ''}></iframe>`;
    body.innerHTML = it.kind === 'html' ? `<div class="artifact-html-surface">${frame}</div>` : frame;
    if(it.kind==='pdf')window.offerPdfTools?.(body,url,it);
  }
  // PowerPoint / Word: the server renders a PDF (LibreOffice, cached) — first open takes a few seconds
  else if (/^(pptx?|ppsx?|odp|docx?|odt|rtf)$/i.test(it.ext || '')) {
    const pv = `${url}&preview=pdf`;
    const loadOfficePreview = async () => {
      body.innerHTML = '<div class="empty">슬라이드를 PDF로 변환하는 중… (처음 한 번만 몇 초 걸립니다)</div>';
      const r = await fetch(pv, { method: 'HEAD' }).catch(() => null);
      if (r && r.ok) {
        body.innerHTML = `<iframe title="${esc(it.name || base(it.path))}" src="${pv}" style="width:100%;height:74vh;border:0;background:#fff"></iframe>`;
        return;
      }
      const missingLo = r?.status === 503 || r?.headers?.get('x-preview-error') === 'missing-libreoffice' || it.previewIssue === 'missing-libreoffice';
      if (missingLo) {
        toast('현재 LibreOffice가 없어 미리보기를 열 수 없습니다. LibreOffice를 설치해 주세요.', 5500, 'danger');
        renderArtifactUnavailable(body, {
          badgeClass: 'warn',
          badgeText: 'LibreOffice 필요',
          title: '현재 LibreOffice가 설치되어 있지 않아 미리보기를 만들 수 없습니다',
          detail: `${(it.ext || 'Office').toUpperCase()} 파일을 Hub에서 바로 보려면 LibreOffice를 설치해 주세요. 설치 후 [다시 시도]를 눌러 주세요.`,
          actions: [
            { label: '설치 명령 복사', primary: true, onClick: () => copy(LIBREOFFICE_INSTALL_CMD) },
            { label: '설치 페이지 열기', href: LIBREOFFICE_DOWNLOAD_URL },
            { label: '다시 시도', onClick: loadOfficePreview },
          ],
        });
      } else {
        toast('미리보기 변환 중 오류가 발생했습니다.', 4500, 'danger');
        renderArtifactUnavailable(body, {
          badgeClass: 'lim',
          badgeText: '변환 실패',
          title: 'Office 문서를 PDF 미리보기로 변환하지 못했습니다',
          detail: '파일이 잠겨 있거나 변환 중 오류가 발생했습니다. 다시 시도하거나 상단에서 원본을 확인하세요.',
          actions: [
            { label: '다시 시도', primary: true, onClick: loadOfficePreview },
          ],
        });
      }
    };
    await loadOfficePreview();
  }
  else if (it.kind === 'markdown' || it.kind === 'text') {
    if (it.size > 3e6) { renderArtifactUnavailable(body, { title: '파일이 커서 미리보기를 생략합니다.', detail: onHubFileHost() ? '허브 PC에서 원본을 확인하세요.' : '다운로드한 뒤 확인하세요.' }); return; }
    let txt;
    try {
      const response = await actionFetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      txt = await response.text();
    } catch (error) {
      const message = document.createElement('div');
      message.setAttribute('role', 'alert');
      message.textContent = `미리보기를 불러오지 못했습니다. (${error.message})`;
      body.replaceChildren(message);
      return;
    }
    if (it.kind === 'markdown') {
      body.innerHTML = md(txt);
      window.ACH_PREVIEW?.hydrateMermaid(body);
    }
    else { let t = txt; if (it.ext === 'json') { try { t = JSON.stringify(JSON.parse(txt), null, 2); } catch {} } body.innerHTML = `<pre class="mdpre">${esc(t)}</pre>`; }
  } else {
    const extLabel = it.ext ? `.${it.ext}` : '해당';
    toast(`현재 ${extLabel} 형식은 내장 미리보기를 지원하지 않습니다.`, 4500, 'danger');
    renderArtifactUnavailable(body, {
      badgeClass: 'dormant',
      badgeText: '미리보기 미지원',
      title: `현재 ${extLabel} 형식은 브라우저에서 바로 미리볼 수 없습니다`,
      detail: onHubFileHost() ? '허브 PC에서 원본을 확인하세요.' : '다운로드한 뒤 기기에서 확인하세요.',
    });
  }
  if (reviewable) bindArtifactReview(d, body, url, it, reviewSource);
  $('[data-av-review-history]', d)?.addEventListener('click', () => openArtifactReviews(url, it, target, () => $('[data-av-review]',d).click()));
  if (diagramId) bindFloorplanDiagramSource(d, diagramId);
}

function positionReviewMark(mark, { x, y, w, h }) {
  Object.assign(mark.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
}

function reviewRegion(media, status, { host, onSelectingChange = () => {}, onCommit, onTap } = {}) {
  const stage = host || document.createElement('div');
  stage.classList.add('review-stage');
  if (!host) {
    media.replaceWith(stage);
    stage.append(media);
  }
  const overlay = document.createElement('div');
  const mark = document.createElement('div');
  overlay.className = 'review-overlay';
  mark.className = 'review-mark';
  overlay.hidden = true;
  mark.hidden = true;
  stage.append(mark, overlay);
  let start, area;
  const setSelecting = selecting => {
    overlay.hidden = !selecting;
    onSelectingChange(selecting);
  };
  const point = (e) => {
    const bounds = stage.getBoundingClientRect();
    const clamp = (n) => Math.max(0, Math.min(1, n));
    return { x: clamp((e.clientX - bounds.left) / bounds.width), y: clamp((e.clientY - bounds.top) / bounds.height) };
  };
  const paint = (end) => {
    area = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), w: Math.abs(end.x - start.x), h: Math.abs(end.y - start.y) };
    mark.hidden = false;
    positionReviewMark(mark, area);
  };
  const clear = () => { area = null; start = null; mark.hidden = true; };
  const commit = () => {
    if (onCommit) {
      onCommit(area);
      clear();
    } else setSelecting(false);
    status.textContent = '영역 선택됨';
  };
  overlay.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    overlay.setPointerCapture(e.pointerId);
    start = { ...point(e), clientX: e.clientX, clientY: e.clientY };
  };
  overlay.onpointermove = (e) => { if (start && overlay.hasPointerCapture(e.pointerId)) paint(point(e)); };
  overlay.onpointerup = (e) => {
    if (!start || !overlay.hasPointerCapture(e.pointerId)) return;
    const tapped = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 5;
    paint(point(e));
    start = null;
    if ((onTap && tapped) || area.w < .004 || area.h < .004) {
      clear();
      status.textContent = '드래그해서 영역을 선택하세요.';
      if (tapped) onTap?.(e.clientX, e.clientY);
    } else commit();
  };
  overlay.onpointercancel = clear;
  return {
    begin() { clear(); setSelecting(true); status.textContent = '드래그해서 영역을 선택하세요.'; stage.scrollIntoView({ block: 'nearest' }); },
    pause() { clear(); setSelecting(false); status.textContent = '원하는 위치로 스크롤한 뒤 영역 선택을 누르세요.'; },
    full() { start = { x: 0, y: 0 }; paint({ x: 1, y: 1 }); start = null; commit(); },
    dispose() {
      if (host) {
        mark.remove();
        overlay.remove();
        host.classList.remove('review-stage');
      } else stage.replaceWith(media);
    },
    clear,
    get selecting() { return !overlay.hidden; },
    get area() { return area; },
  };
}

async function uploadReviewCrop(image, area) {
  await image.decode();
  const sx = Math.floor(area.x * image.naturalWidth), sy = Math.floor(area.y * image.naturalHeight);
  const w = Math.max(1, Math.round(area.w * image.naturalWidth)), h = Math.max(1, Math.round(area.h * image.naturalHeight));
  const scale = Math.min(1, 1600 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d').drawImage(image, sx, sy, w, h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('선택 영역 이미지를 만들 수 없습니다.');
  const r = await actionFetch('/api/upload?name=review-area.png', { method: 'POST', headers: { 'x-token': TOKEN }, body: blob });
  const data = await r.json();
  if (!r.ok || !data.path) throw new Error(data.error || '선택 영역 이미지를 첨부하지 못했습니다.');
  return data.path;
}

function reviewControls(slot, onSubmit, onCancel, { perRegion = false } = {}) {
  slot.innerHTML = `<form class="review-controls">
    <div class="row review-mode">
      <button type="button" class="btn-sm" data-review-move hidden>이동</button>
      <button type="button" class="btn-sm" data-review-drag>영역 선택</button>
      <button type="button" class="ghost btn-sm" data-review-full>전체 영역</button>
      <span class="ums" role="status"></span></div>
    <textarea rows="2" required maxlength="3000" aria-label="수정 코멘트" placeholder="이 영역에서 바꿀 내용을 입력하세요"></textarea>
    <button class="primary btn-sm"></button><button type="button" class="ghost btn-sm" data-review-cancel>취소</button>
  </form>`;
  const form = $('form', slot), status = $('[role=status]', form), comment = $('textarea', form);
  const drag = $('[data-review-drag]', form);
  const button = $('button.primary', form);
  button.textContent = perRegion ? '이 영역 코멘트 보내기' : '수정 요청';
  let sending = false;
  const sync = () => { button.disabled = sending || comment.disabled || !comment.value.trim(); };
  comment.addEventListener('input', sync);
  sync();
  $('[data-review-cancel]', form).onclick = onCancel;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    sending = true;
    comment.readOnly = true;
    sync();
    try { await onSubmit(comment.value.trim(), status); }
    catch (error) { status.textContent = error.message; }
    finally { sending = false; comment.readOnly = false; sync(); }
  };
  return {
    status,
    comment,
    sync,
    get sending() { return sending; },
    setSelecting(selecting) {
      drag.setAttribute('aria-pressed',String(selecting));
      $('[data-review-move]',form).setAttribute('aria-pressed', String(!selecting));
    },
    connect(picker, allowMove = false) {
      const move = $('[data-review-move]', form);
      move.hidden = !allowMove;
      move.onclick = () => picker.pause();
      drag.onclick = () => picker.begin();
      $('[data-review-full]', form).onclick = () => picker.full();
    },
  };
}

function bindReviewElementPick(media, slot, picker, status, signal, addRegion, isSelected) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ghost btn-sm';
  button.textContent = '요소 지정';
  button.setAttribute('aria-pressed', 'false');
  $('[data-review-full]', slot).before(button);

  const outline = document.createElement('div');
  outline.className = 'review-element-outline';
  outline.setAttribute('aria-hidden', 'true');
  outline.hidden = true;
  media.after(outline);
  let armed = false, target = null;
  const clearTarget = () => {
    if (target) media.contentWindow?.postMessage({ type: 'hub-review-element-clear', request: target.request }, '*');
    target = null;
    outline.hidden = true;
  };
  const disarm = () => {
    armed = false;
    button.setAttribute('aria-pressed', 'false');
    $('[data-review-drag]', slot).setAttribute('aria-pressed',String(picker.selecting));
  };
  button.onclick = () => {
    const next = !armed;
    picker.begin();
    if (next) {
      armed = true;
      $('[data-review-drag]',slot).setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed', 'true');
      status.textContent = '수정할 요소를 누르세요.';
    } else disarm();
  };
  window.addEventListener('message', event => {
    const { type, request, selector, bounds, meta } = event.data || {};
    if (event.source !== media.contentWindow || type !== 'hub-review-element' || !target
      || !Number.isSafeInteger(request) || target.request !== request) return;
    if (!target.resolved) {
      target.resolved = true;
      const safeSel = typeof selector === 'string' ? selector.replace(/[\r\n]+/g, ' ').trim().slice(0, 140) : '';
      if (safeSel) {
        const parts = [`HTML 요소: ${safeSel}`];
        if (meta && typeof meta === 'object') {
          const st = meta.styles || {};
          const styleSummary = [
            st.size,
            st.display && `display:${st.display}`,
            st.fontSize && `font:${st.fontSize}`,
            st.color && `color:${st.color}`,
            st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && `bg:${st.backgroundColor}`,
            st.padding && st.padding !== '0px' && `pad:${st.padding}`,
            st.borderRadius && st.borderRadius !== '0px' && `radius:${st.borderRadius}`,
          ].filter(Boolean).join(' · ');
          if (meta.text) parts.push(`텍스트: "${String(meta.text).slice(0, 80)}"`);
          if (styleSummary) parts.push(`스타일: ${styleSummary}`);
          if (meta.html) parts.push(`HTML: \`${String(meta.html).slice(0, 240)}\``);
        }
        target.region.element = parts.join('\n');
        status.textContent = `요소 선택됨 · ${safeSel}${meta?.styles?.size ? ` (${meta.styles.size})` : ''}`;
      }
    }
    outline.hidden = true;
    if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) {
      target.bounds = null;
      return;
    }
    target.bounds = bounds;
    paint();
  }, { signal });
  function paint() {
    outline.hidden = true;
    if (!target?.bounds || !isSelected(target.region)) return;
    const { bounds } = target;
    const [x, y, w, h] = bounds;
    const left = Math.max(x, 0), top = Math.max(y, 0);
    const width = Math.min(x + w, media.clientWidth) - left;
    const height = Math.min(y + h, media.clientHeight) - top;
    if (width <= 0 || height <= 0) return;
    Object.assign(outline.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    outline.hidden = false;
  }
  media.addEventListener('load', clearTarget, { signal });
  signal.addEventListener('abort', () => { clearTarget(); outline.remove(); }, { once: true });

  return {
    disarm,
    paint,
    remove(region) { if (target?.region === region) clearTarget(); },
    pick(clientX, clientY) {
      if (!armed) return false;
      disarm();
      const rect = media.getBoundingClientRect();
      const x = clientX - rect.left, y = clientY - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return true;
      const request = crypto.getRandomValues(new Uint32Array(1))[0];
      const point = { x: x / rect.width, y: y / rect.height, w: 0, h: 0 };
      const region = addRegion(point, true);
      if (!region) return true;
      clearTarget();
      target = { region, request };
      media.contentWindow?.postMessage({ type: 'hub-review-element-request', request, x, y }, '*');
      status.textContent = '영역 선택됨';
      return true;
    },
  };
}

function startArtifactRegionReview({ initial: media, slot, item, isActive, onSubmit, onStop }) {
  const isHtml = item.kind === 'html';
  const host = isHtml ? media.parentElement : null;
  host?.style.setProperty('--review-frame-height', `${host.getBoundingClientRect().height}px`);
  const listener = new AbortController();
  const dispose = () => {
    if (listener.signal.aborted) return;
    listener.abort();
    markers.remove();
    picker.dispose();
    host?.style.removeProperty('--review-frame-height');
  };
  const stop = () => {
    dispose();
    onStop();
  };
  const regions = new Map();
  let nextRegion = 1, elementPick;
  const tools = reviewControls(slot, async (comment) => {
    const number = selected;
    const region = regions.get(number);
    if (!isActive() || !region || region.sent) return;
    if (region.uncertain && !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
    const context = [region.context, region.element].filter(Boolean).join('\n');
    const message = `아래 산출물의 선택 영역을 코멘트에 따라 수정하고 같은 파일을 업데이트해 주세요.\n#${number}\n${context}\n코멘트: ${comment}`;
    try {
      await onSubmit(message, async () => {
        if (!isActive()) return;
        region.sent = true;
        tools.status.textContent = '이 영역의 코멘트를 보냈습니다.';
        if (window.hubMotion?.reduced?.() === false && region.mark.animate && region.button.animate) {
          await Promise.all([region.mark, region.button].map(el =>
            el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})));
        }
        if (!isActive() || !regions.has(number)) return;
        removeRegion(number);
        if (!regions.size) stop();
      }, isHtml ? null : [region.area], comment, regions.size > 1);
    } catch (error) {
      region.uncertain = error.delivery !== 'not-sent';
      if (region.uncertain) throw new Error(`전달 여부 확인 필요 · ${error.message}`);
      throw error;
    }
  }, stop, { perRegion: true });
  const list = document.createElement('div');
  list.className = 'row review-regions';
  list.hidden = true;
  tools.comment.before(list);
  const commentLabel = tools.comment.getAttribute('aria-label');
  const overview = document.createElement('span');
  overview.className = 'review-mini';
  overview.setAttribute('aria-hidden','true');
  if (!isHtml) {
    const miniature = document.createElement('img');
    miniature.src = media.src;
    miniature.alt = '';
    overview.append(miniature);
  }
  const bounds = document.createElement('i');
  overview.append(bounds);
  const note = document.createElement('span');
  note.className = 'ums';
  list.append(overview,note);
  const updateDrafts = () => {
    const others = [...regions].filter(([id,r]) => id !== selected && r.draft.trim()).length;
    note.textContent = others ? `다른 초안 ${others}개 유지` : '';
  };
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'ghost btn-sm';
  remove.textContent = '영역 제거';
  $('[data-review-cancel]', slot).before(remove);
  const markers = document.createElement('div');
  markers.className = 'review-markers';
  let selected = null, scroll = null;
  const selectRegion = number => {
    selected = number;
    const region = regions.get(number);
    for (const [id, region] of regions) {
      region.mark.toggleAttribute('data-selected', id === number);
      region.button.setAttribute('aria-pressed', String(id === number));
    }
    elementPick?.paint();
    remove.hidden = !region;
    tools.comment.disabled = !region;
    tools.comment.hidden = !region;
    const submit = $('button.primary',slot);
    submit.hidden = !region;
    if (region) {
      submit.textContent = `영역 ${number} 보내기`;
      positionReviewMark(bounds,region.area);
    }
    updateDrafts();
    tools.comment.value = region?.draft || '';
    tools.comment.setAttribute('aria-label', region ? `#${number} · ${commentLabel}` : commentLabel);
    tools.sync();
    if (region) tools.comment.focus();
  };
  const removeRegion = number => {
    const region = regions.get(number);
    elementPick?.remove(region);
    region.mark.remove();
    region.button.remove();
    regions.delete(number);
    list.hidden = !regions.size;
    selectRegion(regions.keys().next().value ?? null);
    if (!regions.size) $('[data-review-drag]', slot).focus();
  };
  remove.onclick = () => {
    if (tools.sending || !regions.has(selected) || regions.get(selected).sent) return;
    removeRegion(selected);
    tools.status.textContent = '';
  };
  tools.comment.oninput = () => {
    const region = regions.get(selected);
    if (!region || tools.sending) return;
    region.draft = tools.comment.value;
    updateDrafts();
    region.button.toggleAttribute('data-has-comment', !!region.draft.trim());
  };
  selectRegion(null);
  const choose = number => {
    if (!tools.sending && regions.has(number)) {
      tools.status.textContent = '';
      selectRegion(number);
    }
  };
  const selectAt = (x, y) => {
    const hit = [...regions].reverse().find(([, { mark }]) => {
      const rect = mark.getBoundingClientRect();
      return !mark.hidden && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    });
    if (hit) choose(hit[0]);
  };
  const updateMarkers = () => {
    for (const { mark, area, documentRect } of regions.values()) {
      if (!documentRect) positionReviewMark(mark, area);
      else {
        const { width, height } = media.getBoundingClientRect();
        if (!width || !height) continue;
        const visibleArea = {
          x: (documentRect.x - scroll.x) / width,
          y: (documentRect.y - scroll.y) / height,
          w: documentRect.w / width,
          h: documentRect.h / height,
        };
        mark.hidden = visibleArea.x >= 1 || visibleArea.y >= 1
          || visibleArea.x + visibleArea.w < 0 || visibleArea.y + visibleArea.h < 0;
        positionReviewMark(mark, visibleArea);
      }
    }
  };
  const addRegion = (area, point = false) => {
    if (tools.sending) return;
    const coords = [area.x, area.y, area.w, area.h].map(value => (value * 100).toFixed(1)).join(', ');
    let context = `선택 영역 (왼쪽%, 위%, 너비%, 높이%): ${coords}`;
    if (point) context = `HTML 클릭 좌표 (왼쪽%, 위%): ${coords.split(', ').slice(0, 2).join(', ')}`;
    let documentRect;
    if (isHtml) {
      const { width, height } = media.getBoundingClientRect();
      const x = area.x * width, y = area.y * height;
      context += `\nHTML 뷰포트: ${Math.round(width)}×${Math.round(height)}`;
      if (scroll) {
        documentRect = { x: x + scroll.x, y: y + scroll.y, w: area.w * width, h: area.h * height };
        context += `\n문서 좌표 (왼쪽, 위, 너비, 높이): ${[documentRect.x, documentRect.y, documentRect.w, documentRect.h].map(Math.round).join(', ')}`;
      }
    } else if (media.naturalWidth && media.naturalHeight) {
      const left = Math.floor(area.x * media.naturalWidth), top = Math.floor(area.y * media.naturalHeight);
      const width = Math.max(1, Math.round(area.w * media.naturalWidth));
      const height = Math.max(1, Math.round(area.h * media.naturalHeight));
      context += `\n원본 이미지 픽셀 (왼쪽, 위, 너비, 높이): ${left}, ${top}, ${width}, ${height}`;
    }
    const number = nextRegion++;
    const mark = document.createElement('div');
    mark.className = 'review-mark';
    mark.textContent = number;
    mark.toggleAttribute('data-point', point);
    markers.append(mark);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost btn-sm';
    button.textContent = `#${number}`;
    button.onclick = mark.onclick = () => choose(number);
    const region = { area, documentRect, context, mark, button, draft: '' };
    regions.set(number, region);
    list.hidden = false;
    note.before(button);
    updateMarkers();
    selectRegion(number);
    return region;
  };
  const picker = reviewRegion(media, tools.status, {
    host,
    onSelectingChange(selecting) {
      elementPick?.disarm();
      if (isHtml) tools.setSelecting(selecting);
    },
    onCommit(area) { elementPick?.disarm(); addRegion(area); },
    onTap(x, y) { if (!elementPick?.pick(x, y)) selectAt(x, y); },
  });
  media.after(markers);
  tools.connect(picker, isHtml);
  if (isHtml) {
    elementPick = bindReviewElementPick(media, slot, picker, tools.status, listener.signal, addRegion,
      region => regions.get(selected) === region);
    const options = { signal: listener.signal };
    const requestScroll = () => media.contentWindow?.postMessage({ type: 'hub-review-scroll-request' }, '*');
    window.addEventListener('message', event => {
      const { type, x, y } = event.data || {};
      if (event.source !== media.contentWindow || type !== 'hub-review-scroll' || !Number.isFinite(x) || !Number.isFinite(y)) return;
      scroll = { x, y };
      updateMarkers();
    }, options);
    media.addEventListener('load', requestScroll, options);
    requestScroll();
  }
  if (isHtml && matchMedia('(max-width:760px)').matches) picker.pause();
  else picker.begin();
  return dispose;
}

function bindArtifactReview(dialog, body, url, item, current) {
  const target = artifactReviewTarget(current);
  const slot = $('[data-av-review-slot]', dialog);
  const trigger = $('[data-av-review]', dialog);
  const refreshButton = $('[data-av-refresh]', dialog);
  const capture = $('[data-av-capture]', dialog);
  const initial = $('img,iframe', body);
  const originalUrl = initial.src;
  const status = $('[data-av-status]',dialog);
  const indicate = value => { if (status) status.textContent = value; };
  initial.addEventListener('load', () => indicate('열림'));
  initial.addEventListener('error', () => indicate('열기 실패'));
  if (initial.complete) indicate(initial.naturalWidth ? '열림' : '열기 실패');
  let active = false, revision = '', watching = false, refreshTimer, disposeReview, uncertain = false;
  const file = quotePath(item.abs || item.path);
  const sendReview = async (message, attachment, onSent, regions, comment, hasOtherRegions = false) => {
    const term = artifactTermFor(target);
    if (target?.kind === 'term' && !term) throw artifactTargetChanged();
    if (term?.agent) {
      if (uncertain && !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
      const text = [message, file, attachment ? quotePath(attachment) : ''].filter(Boolean).join('\n');
      let result;
      try {
        const send = message => sendWithRegionCheck(initial, item, regions, current, message,
          () => sendArtifactReviewToTerm(target, message), comment);
        result = comment !== undefined ? await sendTrackedArtifactReview(url, target, text, comment, send) : await send(text);
      } catch (error) {
        if (comment !== undefined) throw error;
        uncertain = error.delivery !== 'not-sent';
        throw new Error(uncertain ? `전달 여부 확인 필요 · ${error.message}` : error.message);
      }
      uncertain = false;
      await onSent();
      toast(result?.queued ? '전송 대기열에 추가했습니다.' : '세션에 보냈습니다');
      return;
    }
    if (comment !== undefined && target?.kind === 'recent') {
      await sendTrackedArtifactReview(url, current, `${message}\n${file}`, comment,
        text => sendAreaReviewInChat(text, current));
      await onSent();
      return;
    }
    if (comment === undefined && !hasOtherRegions && typeof stageReviewInChat === 'function' && stageReviewInChat(`${message}\n${file}`, attachment, current)) {
      dialog.close();
      return;
    }
    const box = $('.aview', dialog);
    sendPathDialog(item.abs || item.path, {
      parent: dialog, focus: true, attachment, message, onSent,
      sendReview: comment === undefined ? undefined : (target, text) => sendTrackedArtifactReview(url,
        target, text, comment, prompt => sendArtifactReviewToTerm(target, prompt)),
      onClose: () => { box.inert = false; ($('textarea', slot) || capture || trigger).focus(); },
    });
    box.inert = true;
    dialog.append($('[data-av-edge=end]', dialog));
  };
  if (capture) capture.onclick = async () => {
    try {
      await openScreenReview(async (comment, attachment) => {
        if (!dialog.open) return;
        await sendReview(`첨부한 화면 영역의 코멘트를 반영해 이 HTML 산출물 파일을 업데이트해 주세요.\n코멘트: ${comment}`, attachment, checkRevision);
      });
    } catch (error) { if (error.name !== 'NotAllowedError') toast(error.message, 6000, 'danger'); }
  };
  const refresh = () => {
    const updated = new URL(originalUrl);
    updated.searchParams.set('v', String(Date.now()));
    indicate('갱신 중…');
    initial.src = updated.href;
  };
  refreshButton.onclick = refresh;
  dialog.addEventListener('close', () => {
    clearInterval(refreshTimer);
    disposeReview?.();
  }, { once: true });
  async function checkRevision() {
    if (watching || !dialog.open || active || document.hidden) return;
    watching = true;
    try {
      const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (!r.ok) { indicate('확인 실패'); return; }
      if (status?.textContent === '확인 실패') indicate('확인됨');
      const etag = r.headers.get('etag');
      if (etag && revision && etag !== revision) refresh();
      if (etag) revision = etag;
    } catch { indicate('확인 실패'); } finally { watching = false; }
  }
  void checkRevision();
  refreshTimer = setInterval(checkRevision, 5000);

  trigger.onclick = () => {
    if (active) return;
    active = true;
    $('[data-av-more][aria-expanded=true]',dialog)?.click();
    trigger.disabled = true;
    refreshButton.disabled = true;
    if (capture) capture.disabled = true;
    const stopReview = () => {
      active = false;
      disposeReview = null;
      slot.replaceChildren();
      trigger.disabled = false;
      refreshButton.disabled = false;
      if (capture) capture.disabled = false;
      trigger.focus();
      void checkRevision();
    };
    try {
      disposeReview = startArtifactRegionReview({
        initial, slot, item, isActive: () => dialog.open && active,
        onSubmit: (message, sent, regions, comment, hasOtherRegions) =>
          sendReview(message, '', sent, regions, comment, hasOtherRegions),
        onStop: stopReview,
      });
    } catch (error) {
      stopReview();
      slot.textContent = error.message;
    }
  };
}

async function openScreenReview(onReady) {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true });
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  let blob;
  try {
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  } finally {
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  }
  if (!blob) throw new Error('화면을 캡처하지 못했습니다.');
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement('dialog');
  dialog.className = 'dlg artifact-preview';
  dialog.setAttribute('aria-label', '화면 영역 코멘트');
  dialog.innerHTML = '<div class="box wide aview"><div data-screen-controls></div><div class="avbody"><img alt="선택한 공유 화면" class="review-screenshot"></div></div>';
  const image = $('img', dialog);
  image.src = url;
  document.body.append(dialog);
  dialog.onclose = () => { URL.revokeObjectURL(url); dialog.remove(); };
  dialog.showModal();
  let picker;
  const controls = reviewControls($('[data-screen-controls]', dialog), async (comment) => {
    if (!picker.area || !comment) throw new Error('영역과 코멘트를 입력하세요.');
    const attachment = await uploadReviewCrop(image, picker.area);
    if (!dialog.open) return;
    await onReady(comment, attachment);
    dialog.close();
  }, () => dialog.close());
  picker = reviewRegion(image, controls.status);
  controls.connect(picker);
  $('[data-review-drag]', dialog).focus();
}
