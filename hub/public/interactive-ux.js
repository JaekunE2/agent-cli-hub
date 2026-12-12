// Context-aware interactive UX cues & micro-feedback (Items #1-#18)
'use strict';

window.HUB_UX = (() => {
  const DRAFT_KEY = 'ach.chatDrafts.v1';
  const SEEN_KEY = 'ach.lastSeenGi.v1';
  const gitCache = new Map(); // cwd -> { at, data }
  const codeCache = new Map(); // key -> { at, data }
  let gpuCache = { at: 0, data: null };
  let lastNetDown = false;
  let netHideTimer = null;
  let doneBannerTimer = null;
  let directFloatTimer = null;

  const safeEsc = (s) => (typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  // ---------- #8 Session Draft Persistence ----------
  function loadMap(key) {
    try {
      const o = JSON.parse(localStorage.getItem(key) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch { return {}; }
  }
  function saveMap(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }
  const drafts = {
    get(k) { return k ? String(loadMap(DRAFT_KEY)[String(k)] || '') : ''; },
    set(k, val) {
      if (!k) return;
      const all = loadMap(DRAFT_KEY);
      const txt = String(val || '');
      if (txt.trim()) all[String(k)] = txt.slice(0, 8000);
      else delete all[String(k)];
      // Keep most recent 40 drafts
      const keys = Object.keys(all);
      if (keys.length > 40) delete all[keys[0]];
      saveMap(DRAFT_KEY, all);
    },
    clear(k) { this.set(k, ''); },
    has(sid, termId) {
      const all = loadMap(DRAFT_KEY);
      if (sid) return !!all[String(sid)]?.trim();
      if (termId && all[`term:${termId}`]?.trim()) return true;
      return false;
    },
  };

  // ---------- #5 Last-Seen Message Index (Unread Divider) ----------
  const seen = {
    get(sid) {
      if (!sid) return -1;
      const v = loadMap(SEEN_KEY)[String(sid)];
      return typeof v === 'number' ? v : -1;
    },
    set(sid, gi) {
      if (!sid || typeof gi !== 'number' || gi < 0) return;
      const all = loadMap(SEEN_KEY);
      if ((all[String(sid)] ?? -1) >= gi) return;
      all[String(sid)] = gi;
      const keys = Object.keys(all);
      if (keys.length > 120) delete all[keys[0]];
      saveMap(SEEN_KEY, all);
    },
  };

  // ---------- #1 Situation-Aware Floating Bottom Chip ----------
  function updateFloatingChip(floatWrap, { working = false, deferred = false, newReplies = 0, hasMore = false, actionText = '' } = {}) {
    if (!floatWrap || !floatWrap.isConnected) return;
    const btn = floatWrap.querySelector('.scroll-bottom-btn');
    if (!btn) return;
    btn.classList.toggle('state-working', working && !newReplies);
    btn.classList.toggle('state-arrived', !!newReplies || (!working && deferred));
    const icoDown = (window.UI_ICO || {}).chevDown || '↓';
    let html;
    let label;
    if (newReplies) {
      label = '새 응답 ' + newReplies + '건 · 첫 새 응답으로 이동';
      html = '<span>새 응답 ' + newReplies + '건</span>' + icoDown;
    } else if (working) {
      const shortAct = actionText ? ` · ${actionText}` : '';
      html = `<span class="dot busy" style="width:6px;height:6px"></span><span>작업 중${safeEsc(shortAct)} · 보기</span>${icoDown}`;
      label = '작업 중 · 최신 진행 보기';
    } else if (deferred) {
      html = `<span>최근 변경 보기</span>${icoDown}`;
      label = '최근 변경 보기 · 맨 아래로 이동';
    } else if (hasMore) {
      html = `${icoDown}<span>최신 대화</span>`;
      label = '최신 대화로 이동';
    } else {
      html = `${icoDown}<span>최하단</span>`;
      label = '대화 최하단으로 이동';
    }
    if (btn.dataset.chipSig !== html) {
      btn.dataset.chipSig = html;
      btn.innerHTML = html;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  // ---------- #2 Live Working Action 1-Line Summary ----------
  function summarizeLiveAction(previewText = '', messages = []) {
    const raw = String(previewText || '').trim();
    const lines = raw ? raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    const tail = lines.slice(-6).join('\n');
    const lastTool = [...(messages || [])].reverse().find((m) => m.role === 'assistant' && String(m.text || '').startsWith('⚙'));
    const probe = `${tail}\n${lastTool?.text || ''}`;
    const fileM = probe.match(/([\w.-]+\.(?:js|ts|tsx|jsx|css|html|json|py|md|sh|ps1|yaml|yml))\b/i);
    const fname = fileM ? fileM[1] : '';

    if (/\b(?:edit_file|write_file|Edit|Write|NotebookEdit|replace_file)\b|수정 중|편집 중/i.test(probe)) {
      return fname ? `파일 수정 중 (${fname})` : '파일 수정 중';
    }
    if (/\b(?:npm\s+test|node\s+--test|pytest|jest|vitest|playwright)\b|테스트/i.test(probe)) {
      return '테스트 실행 중';
    }
    if (/\b(?:git\s+(?:status|diff|commit|push|log))\b/i.test(probe)) {
      return 'Git 확인 중';
    }
    if (/\b(?:run_command|Bash|shell|PowerShell)\b/i.test(probe)) {
      return '명령 실행 중';
    }
    if (/\b(?:search_web|WebSearch|WebFetch|fetch)\b/i.test(probe)) {
      return '웹 정보 조회 중';
    }
    if (/\b(?:grep|ripgrep|Select-String|Glob|find_by_name)\b|검색/i.test(probe)) {
      return '코드 검색 중';
    }
    if (/\b(?:read_file|Read|view_file)\b/i.test(probe)) {
      return fname ? `파일 읽는 중 (${fname})` : '파일 읽는 중';
    }
    return fname ? `작업 중 (${fname})` : '응답 생성 중';
  }

  // ---------- #3 Tool Group Mini Result Badges + File Jump Chips ----------
  function buildToolGroupSummaryHTML(toolBuf) {
    if (!Array.isArray(toolBuf) || !toolBuf.length) return '';
    let edits = 0, reads = 0, runs = 0, searches = 0;
    const files = [];
    const seenFiles = new Set();
    for (const x of toolBuf) {
      const txt = String(x?.m?.text || '');
      if (/\b(?:edit_file|write_file|Edit|Write|replace|multi_replace)\b/i.test(txt)) edits++;
      else if (/\b(?:read_file|Read|view_file)\b/i.test(txt)) reads++;
      else if (/\b(?:run_command|Bash|cmd|powershell|exec)\b/i.test(txt)) runs++;
      else if (/\b(?:grep|glob|search|find)\b/i.test(txt)) searches++;
      const fm = txt.match(/([A-Za-z]:[\\/][^\s"'`<>|]+?\.(?:js|ts|tsx|jsx|css|html|json|py|md|yml|yaml|txt)|[\w./\\-]+?\.(?:js|ts|tsx|jsx|css|html|json|py|md))\b/i);
      if (fm && files.length < 2) {
        const rawPath = fm[1];
        const baseName = rawPath.split(/[\\/]/).pop();
        if (baseName && !seenFiles.has(baseName.toLowerCase())) {
          seenFiles.add(baseName.toLowerCase());
          files.push({ rawPath, baseName });
        }
      }
    }
    const badges = [];
    if (edits) badges.push(`<span class="tg-mini edit">수정 ${edits}</span>`);
    if (reads) badges.push(`<span class="tg-mini read">읽기 ${reads}</span>`);
    if (runs) badges.push(`<span class="tg-mini run">명령 ${runs}건</span>`);
    if (searches) badges.push(`<span class="tg-mini search">검색 ${searches}</span>`);
    const fileChips = files.map((f) => {
      const tip = `${f.rawPath} 열기`;
      return `<button type="button" class="tg-file-chip" data-tool-jump-path="${safeEsc(f.rawPath)}" title="${safeEsc(tip)}">${safeEsc(f.baseName)}</button>`;
    }).join('');
    return `${badges.length ? `<span class="tg-badges">${badges.join('')}</span>` : ''}${fileChips ? `<span class="tg-files">${fileChips}</span>` : ''}`;
  }

  // ---------- #4 & #16 Turn Completion Summary Footer + Checkpoint Actions ----------
  function buildTurnFooterHTML({ elapsedMs = 0, toolCount = 0, hasEdits = false, gi = -1, ts = '' }) {
    if (!toolCount && elapsedMs < 3000) return '';
    const bits = [];
    if (elapsedMs >= 1000 && elapsedMs < 3600_000) {
      bits.push(`${(elapsedMs / 1000).toFixed(1)}초`);
    }
    if (toolCount > 0) bits.push(`도구 ${toolCount}건`);
    if (!bits.length) return '';
    return `<div class="turn-ux-foot" data-turn-gi="${gi}" data-turn-ts="${safeEsc(ts)}" data-turn-edits="${hasEdits ? '1' : '0'}">
      <span class="turn-ux-meta">✓ 완료 · ${safeEsc(bits.join(' · '))}</span>
      <span class="turn-ux-acts" data-turn-ck-host></span>
    </div>`;
  }

  async function getGitReviewCached(cwd, force = false) {
    if (!cwd || typeof api !== 'function') return null;
    const key = String(cwd).toLowerCase();
    const hit = gitCache.get(key);
    if (!force && hit && Date.now() - hit.at < 15_000) return hit.data;
    try {
      const data = await api(`/api/git/review?cwd=${encodeURIComponent(cwd)}`);
      gitCache.set(key, { at: Date.now(), data });
      return data;
    } catch { return hit?.data || null; }
  }

  async function openToolFile(file, cwd) {
    if (!file) return;
    const gen = viewGen;
    const open = (root, path) => {
      if (gen !== viewGen) return;
      if (/\.md$/i.test(path)) return openLinkedFile(path, 0, { cwd: root });
      return window.HUB_CODE?.open({ cwd: root, path, mode: 'files' });
    };
    const rel = file.replaceAll('\\', '/').replace(/^\.\//, '');
    if (!cwd || /^(?:[a-z]:|\/)/i.test(rel) || rel.split('/').includes('..')) return open(cwd, file);

    const canRead = async (root) => {
      const qs = new URLSearchParams({ cwd: root, path: rel });
      const result = await api(`/api/code/file?${qs}`).catch(() => null);
      return result?.ok === true;
    };
    if (await canRead(cwd)) return open(cwd, rel);
    const git = await getGitReviewCached(cwd);
    const root = git?.ok && git.root ? git.root : cwd;
    if (root !== cwd && await canRead(root)) return open(root, rel);
    if (!rel.includes('/')) {
      const qs = new URLSearchParams({ cwd: root, q: rel });
      const { files = [] } = await api(`/api/code/find?${qs}`).catch(() => ({}));
      const matches = files.filter(path => path.split('/').at(-1).toLowerCase() === rel.toLowerCase());
      if (matches.length === 1 && files.length < 12) return open(root, matches[0]);
      if (matches.length > 1 && gen === viewGen) return toast('같은 이름의 파일이 여러 개입니다. 전체 경로로 열어 주세요.');
    }
    const missing = '파일을 찾을 수 없습니다.';
    if (gen === viewGen) toast(`${missing} (${file})`, 5000, 'danger');
  }

  async function hydrateTurnCheckpoints(msgsHost, cwd) {
    if (!msgsHost || !cwd) return;
    const footers = [...msgsHost.querySelectorAll('.turn-ux-foot')];
    if (!footers.length) return;
    const git = await getGitReviewCached(cwd);
    if (!msgsHost.isConnected || !git?.ok) return;
    const checkpoints = Array.isArray(git.checkpoints) ? git.checkpoints : [];
    const dirtyCount = Array.isArray(git.files) ? git.files.length : 0;
    const lastFooter = footers[footers.length - 1];

    for (const ft of footers) {
      const host = ft.querySelector('[data-turn-ck-host]');
      if (!host) continue;
      const tsMs = ft.dataset.turnTs ? new Date(ft.dataset.turnTs).getTime() : 0;
      const isLast = ft === lastFooter;
      let matchedCk = null;
      if (tsMs && checkpoints.length) {
        matchedCk = checkpoints.find((c) => {
          const ct = new Date(c.createdAt || c.ts || 0).getTime();
          return ct && Math.abs(ct - tsMs) < 120_000;
        }) || (isLast && ft.dataset.turnEdits === '1' ? checkpoints[0] : null);
      }
      const btns = [];
      if (isLast && dirtyCount > 0 && ft.dataset.turnEdits === '1') {
        btns.push(`<button type="button" class="ghost btn-sm turn-ux-btn" data-ux-open-diff="1">± 변경점 (${dirtyCount})</button>`);
      }
      if (matchedCk?.id) {
        btns.push(`<button type="button" class="ghost btn-sm turn-ux-btn" data-ux-restore-ck="${safeEsc(matchedCk.id)}" title="${safeEsc(matchedCk.label || '체크포인트 복구')}">↺ 이 시점으로 복구</button>`);
      }
      if (btns.length) {
        host.innerHTML = btns.join('');
        host.querySelector('[data-ux-open-diff]')?.addEventListener('click', () => {
          if (typeof window.mountGitReviewPanel === 'function' && typeof openDrawer === 'function') {
            const drw = openDrawer({ title: `Git 변경 검토 (${base(cwd)})`, width: 760, bodyHTML: '<div id="uxGitReviewHost"></div>' });
            const h = drw?.querySelector?.('#uxGitReviewHost') || document.getElementById('uxGitReviewHost');
            if (h) window.mountGitReviewPanel(h, { cwd, compact: true });
          }
        });
        host.querySelector('[data-ux-restore-ck]')?.addEventListener('click', async (ev) => {
          const cid = ev.currentTarget.dataset.uxRestoreCk;
          if (!cid || !confirm('작업 폴더를 이 체크포인트 시점으로 되돌릴까요?')) return;
          try {
            const r = await api('/api/git/checkpoint/restore', { method: 'POST', body: { cwd, checkpointId: cid } });
            if (!r?.ok) throw new Error(r?.error || '복구에 실패했습니다.');
            gitCache.delete(String(cwd).toLowerCase());
            toast('체크포인트 시점으로 복구했습니다');
          } catch (e) { toast(e.message || '복구 실패', 5000, 'danger'); }
        });
      }
    }
  }

  // ---------- #5 Full-Conversation Scrubbable Question Dot Rail + TOC Popover ----------
  let tocPop = null;
  let tocAnchor = null;
  const qCache = new Map(); // sid -> { total, at, questions }

  function closeQuestionToc() {
    if (tocPop) { tocPop.remove(); tocPop = null; }
    if (tocAnchor) { tocAnchor.setAttribute('aria-expanded', 'false'); tocAnchor = null; }
  }

  async function fetchFullQuestions(sid, totalHint = 0) {
    if (!sid || typeof api !== 'function') return null;
    const hit = qCache.get(sid);
    if (hit && hit.total === totalHint && Date.now() - hit.at < 20_000) return hit;
    try {
      const res = await api(`/api/transcript/questions?id=${encodeURIComponent(sid)}`);
      if (res?.ok && Array.isArray(res.questions)) {
        const rec = { total: Number(res.total) || totalHint || 0, at: Date.now(), questions: res.questions };
        qCache.set(sid, rec);
        return rec;
      }
    } catch {}
    return hit || null;
  }

  async function syncQuestionRail(container, msgsHost, { sid = '', total = 0 } = {}) {
    if (!container || !msgsHost) return;
    const shell = container.closest('.chat-shell');
    if (!shell) return;

    let full = sid ? await fetchFullQuestions(sid, total) : null;
    if (!container.isConnected) return;
    let questions = full?.questions || [];
    let totalMsgs = full?.total || total || container._chatMsgTotal || 0;
    if (!questions.length) {
      questions = [...msgsHost.querySelectorAll('.msg.user[data-gi]')].map((el) => ({
        gi: Number(el.dataset.gi),
        text: (el.querySelector('.msg-body')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        ts: '',
      })).filter((x) => x.text);
    }
    let rail = shell.querySelector('.chat-q-rail');
    if (questions.length < 3) {
      if (rail) rail.remove();
      return;
    }
    if (!rail) {
      rail = document.createElement('nav');
      rail.className = 'chat-q-rail';
      rail.setAttribute('aria-label', '전체 질문 빠른 이동');
      shell.append(rail);
    }
    rail._uxQuestions = questions;
    rail._uxTotal = totalMsgs;

    // Represent the FULL conversation (#1 to #N) with up to 20 evenly distributed dots; scrubbing accesses every single question 1..N
    const maxDots = 20;
    const dotIndices = [];
    if (questions.length <= maxDots) {
      for (let i = 0; i < questions.length; i++) dotIndices.push(i);
    } else {
      for (let i = 0; i < maxDots; i++) {
        dotIndices.push(Math.round((i * (questions.length - 1)) / (maxDots - 1)));
      }
    }
    const sig = `${questions.length}:${dotIndices[0]}:${dotIndices[dotIndices.length - 1]}`;
    if (rail.dataset.sig !== sig) {
      rail.dataset.sig = sig;
      rail.innerHTML = dotIndices.map((qIdx, dIdx) => {
        const q = questions[qIdx];
        const tip = `#${qIdx + 1}/${questions.length} · ${q.text.slice(0, 48)}`;
        return `<span class="chat-q-dot" data-dot-idx="${dIdx}" data-q-idx="${qIdx}" title="${safeEsc(tip)}"></span>`;
      }).join('');
    }

    const updateActiveDot = () => {
      const qs = rail._uxQuestions || [];
      if (!qs.length) return;
      const cTop = container.getBoundingClientRect().top + 48;
      let visGi = -1;
      for (const el of msgsHost.querySelectorAll('.msg[data-gi]')) {
        if (el.getBoundingClientRect().top <= cTop) visGi = Number(el.dataset.gi);
      }
      if (visGi < 0) return;
      let activeQ = 0;
      for (let i = 0; i < qs.length; i++) {
        if (qs[i].gi <= visGi) activeQ = i;
        else break;
      }
      let bestDot = null, bestDiff = Infinity;
      for (const d of rail.querySelectorAll('.chat-q-dot')) {
        const diff = Math.abs(Number(d.dataset.qIdx) - activeQ);
        if (diff < bestDiff) { bestDiff = diff; bestDot = d; }
      }
      rail.querySelectorAll('.chat-q-dot').forEach((d) => d.classList.toggle('on', d === bestDot));
    };
    updateActiveDot();

    if (!rail._uxScrubBound) {
      rail._uxScrubBound = true;
      let tipEl = null;
      let dragging = false;
      let scrubIdx = -1;

      const ensureTip = () => {
        if (!tipEl || !tipEl.isConnected) {
          tipEl = document.createElement('div');
          tipEl.className = 'chat-q-tip';
          tipEl.hidden = true;
          shell.append(tipEl);
        }
        return tipEl;
      };
      const hideTip = () => {
        if (tipEl) tipEl.hidden = true;
      };
      const pickAtY = (clientY) => {
        const qs = rail._uxQuestions || [];
        if (!qs.length) return -1;
        const r = rail.getBoundingClientRect();
        const pad = 8;
        const span = Math.max(1, r.height - pad * 2);
        const ratio = Math.max(0, Math.min(1, (clientY - r.top - pad) / span));
        const idx = Math.round(ratio * (qs.length - 1));
        scrubIdx = idx;
        const q = qs[idx];
        const t = ensureTip();
        const shellR = shell.getBoundingClientRect();
        t.innerHTML = `<span class="qtip-num">#${idx + 1}/${qs.length}</span><span class="qtip-txt">${safeEsc(q.text.slice(0, 64))}</span>`;
        t.hidden = false;
        const relY = Math.max(16, Math.min(shellR.height - 44, clientY - shellR.top - 14));
        t.style.top = `${relY}px`;
        // Highlight closest dot while scrubbing
        let bestDot = null, bestDiff = Infinity;
        for (const d of rail.querySelectorAll('.chat-q-dot')) {
          const diff = Math.abs(Number(d.dataset.qIdx) - idx);
          if (diff < bestDiff) { bestDiff = diff; bestDot = d; }
        }
        rail.querySelectorAll('.chat-q-dot').forEach((d) => d.classList.toggle('on', d === bestDot));
        return idx;
      };
      const commitJump = (idx) => {
        const qs = rail._uxQuestions || [];
        if (idx < 0 || idx >= qs.length) return;
        const q = qs[idx];
        container._jumpToIndex?.(q.gi, rail._uxTotal || 0);
      };

      rail.addEventListener('pointerdown', (e) => {
        dragging = true;
        rail.classList.add('scrubbing');
        try { rail.setPointerCapture(e.pointerId); } catch {}
        pickAtY(e.clientY);
      });
      rail.addEventListener('pointermove', (e) => {
        if (dragging || e.pointerType === 'mouse') pickAtY(e.clientY);
      });
      rail.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        rail.classList.remove('scrubbing');
        try { rail.releasePointerCapture(e.pointerId); } catch {}
        const idx = pickAtY(e.clientY);
        hideTip();
        commitJump(idx);
      });
      rail.addEventListener('pointercancel', () => {
        dragging = false;
        rail.classList.remove('scrubbing');
        hideTip();
      });
      rail.addEventListener('pointerleave', () => {
        if (!dragging) { hideTip(); updateActiveDot(); }
      });
    }

    if (!container._uxRailBound) {
      container._uxRailBound = true;
      let hideT = null;
      container.addEventListener('scroll', () => {
        const rEl = shell.querySelector('.chat-q-rail');
        if (!rEl) return;
        rEl.classList.add('visible');
        clearTimeout(hideT);
        hideT = setTimeout(() => { if (!rEl.classList.contains('scrubbing')) rEl.classList.remove('visible'); }, 1800);
        updateActiveDot();
      }, { passive: true });
    }
  }

  async function toggleQuestionToc(anchorBtn, { sid = '', chatHost = null } = {}) {
    if (!anchorBtn) return;
    if (tocPop && tocAnchor === anchorBtn) { closeQuestionToc(); return; }
    closeQuestionToc();
    tocAnchor = anchorBtn;
    anchorBtn.setAttribute('aria-expanded', 'true');

    const pop = document.createElement('div');
    pop.className = 'ux-toc-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', '질문 목차');
    pop.innerHTML = `<div class="toc-hd">
        <span class="toc-title" data-toc-title>질문 목차</span>
        <button type="button" class="ghost icon-btn btn-sm" data-toc-close aria-label="닫기">${(window.UI_ICO || {}).close || '✕'}</button>
      </div>
      <div class="toc-search"><input type="search" data-toc-filter placeholder="질문 검색…" aria-label="질문 검색" autocomplete="off"></div>
      <div class="toc-list" data-toc-list><div class="toc-empty">불러오는 중…</div></div>`;
    document.body.append(pop);
    tocPop = pop;

    const place = () => {
      if (!pop.isConnected || !anchorBtn.isConnected) return;
      const r = anchorBtn.getBoundingClientRect();
      const vw = window.innerWidth || 1200;
      const vh = window.innerHeight || 800;
      const w = Math.min(400, vw - 24);
      pop.style.width = `${w}px`;
      const left = Math.max(12, Math.min(r.right - w, vw - w - 12));
      const h = pop.offsetHeight || 320;
      const top = r.top - h - 8 > 12 ? (r.top - h - 8) : Math.max(12, Math.min(r.bottom + 8, vh - h - 12));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    };
    place();
    pop.querySelector('[data-toc-close]').onclick = closeQuestionToc;

    const onDocDown = (e) => {
      if (!pop.isConnected) { document.removeEventListener('pointerdown', onDocDown, true); return; }
      if (!pop.contains(e.target) && !anchorBtn.contains(e.target)) {
        document.removeEventListener('pointerdown', onDocDown, true);
        closeQuestionToc();
      }
    };
    const onKey = (e) => {
      if (!pop.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onKey, true);
        closeQuestionToc();
        anchorBtn.focus();
      }
    };
    document.addEventListener('pointerdown', onDocDown, true);
    document.addEventListener('keydown', onKey, true);

    let items = [];
    let totalMsgs = 0;
    if (sid && typeof api === 'function') {
      try {
        const res = await api(`/api/transcript/questions?id=${encodeURIComponent(sid)}`);
        if (res?.ok && Array.isArray(res.questions)) {
          items = res.questions;
          totalMsgs = Number(res.total) || 0;
        }
      } catch {}
    }
    if (!items.length && chatHost) {
      items = [...chatHost.querySelectorAll('.msg.user[data-gi]')].map((el) => ({
        gi: Number(el.dataset.gi),
        text: (el.querySelector('.msg-body')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140),
        ts: '',
      })).filter((x) => x.text);
      totalMsgs = chatHost._chatMsgTotal || items.length;
    }
    if (!pop.isConnected) return;

    // Detect currently visible user question in viewport
    let activeGi = -1;
    if (chatHost) {
      const cTop = chatHost.getBoundingClientRect().top + 48;
      for (const el of chatHost.querySelectorAll('.msg.user[data-gi]')) {
        if (el.getBoundingClientRect().top <= cTop) activeGi = Number(el.dataset.gi);
      }
    }

    const titleEl = pop.querySelector('[data-toc-title]');
    const listEl = pop.querySelector('[data-toc-list]');
    const filterIn = pop.querySelector('[data-toc-filter]');
    if (titleEl) titleEl.textContent = `질문 목차 (${items.length}개)`;

    const renderList = (q = '') => {
      const needle = String(q || '').trim().toLowerCase();
      const filtered = items
        .map((it, idx) => ({ ...it, num: idx + 1 }))
        .filter((it) => !needle || it.text.toLowerCase().includes(needle));
      if (!filtered.length) {
        listEl.innerHTML = `<div class="toc-empty">${items.length ? '일치하는 질문이 없습니다' : '기록된 질문이 없습니다'}</div>`;
        place();
        return;
      }
      listEl.innerHTML = filtered.map((it) => {
        const dt = it.ts ? new Date(it.ts) : null;
        const when = dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
        const isCur = it.gi === activeGi;
        return `<button type="button" class="toc-item${isCur ? ' on' : ''}" data-toc-gi="${it.gi}">
          <span class="toc-num">#${it.num}</span>
          <span class="toc-txt">${safeEsc(it.text)}</span>
          ${when ? `<span class="toc-ts">${safeEsc(when)}</span>` : ''}
        </button>`;
      }).join('');
      listEl.querySelectorAll('[data-toc-gi]').forEach((btn) => {
        btn.onclick = () => {
          const gi = Number(btn.dataset.tocGi);
          closeQuestionToc();
          chatHost?._jumpToIndex?.(gi, totalMsgs);
        };
      });
      place();
      if (!needle) {
        const curBtn = listEl.querySelector('.toc-item.on') || listEl.lastElementChild;
        curBtn?.scrollIntoView({ block: 'center' });
      }
    };
    renderList();
    filterIn?.addEventListener('input', () => renderList(filterIn.value));
    filterIn?.focus();
  }

  // ---------- #6 Contextual One-Tap Follow-Up Chips ----------
  async function syncSmartFollowups(hostEl, { cwd = '', agent = '', chatHost = null, isBusy = false, hasText = false, onRunPrompt, onOpenGit } = {}) {
    if (!hostEl || !hostEl.isConnected) return;
    if (isBusy || hasText) {
      hostEl.hidden = true;
      return;
    }
    const msgs = chatHost ? [...chatHost.querySelectorAll('.msg.assistant[data-mi]')] : [];
    const lastA = msgs[msgs.length - 1];
    const lastText = lastA?.querySelector('.msg-bubble')?.textContent?.trim() || '';
    const hasDomFailure = !!(lastA && (lastA.querySelector('.chat-work-failure, [data-work-fix], [data-verify-fix]') || chatHost?.querySelector?.('.msg-direct-a:last-of-type [style*="--danger"]')));
    const looksResolved = /(?:오류\s*0건|0\s*errors?|모두\s*통과|전체\s*통과|수정\s*완료|해결\s*완료|검증\s*완료|정상\s*확인)/i.test(lastText);
    const hasRealError = hasDomFailure || (!looksResolved && /(?:Traceback \(most recent call last\)|AssertionError|SyntaxError:|TypeError:|ReferenceError:|Command exited with code [1-9]|ERR_ASSERTION|실패했습니다|오류가 발생했습니다|실행하지 못했습니다)/i.test(lastText));
    const git = cwd ? await getGitReviewCached(cwd) : null;
    if (!hostEl.isConnected) return;
    const dirtyCount = git?.ok && Array.isArray(git.files) ? git.files.length : 0;

    const curAg = String(agent || '').toLowerCase();
    const otherClis = ['claude', 'codex', ...(state?.features?.agy === false ? [] : ['agy'])].filter((a) => a !== curAg);

    const chips = [];
    if (dirtyCount > 0) {
      chips.push({ id: 'git-review', label: `변경 검토 (${dirtyCount})`, kind: 'git' });
      chips.push({ id: 'commit-push', label: '커밋 · 푸시', prompt: '변경된 파일 확인하고 커밋 후 푸시 진행해줘' });
    }
    if (hasRealError) {
      chips.push({ id: 'fix-err', label: '원인 분석 후 수정', prompt: '방금 발생한 오류의 원인을 분석해서 바로 수정해줘' });
      if (otherClis.length) {
        chips.push({ id: 'cross-check', label: '다른 CLI 교차 검증 ▾', kind: 'cross-check', targets: otherClis });
      }
    } else if (lastText.length > 480 && chips.length < 3) {
      if (/(?:제안|추천|방안|계획|진행할까요|해 드릴까요|적용해 드릴까요)/i.test(lastText)) {
        chips.push({ id: 'proceed', label: '이대로 진행', prompt: '제안한 대로 바로 진행해줘' });
      }
      chips.push({ id: 'summarize', label: '핵심만 요약', prompt: '위 내용을 핵심 3줄로 요약해줘' });
    }
    const finalChips = chips.slice(0, 3);
    if (!finalChips.length) {
      hostEl.hidden = true;
      return;
    }
    const sig = finalChips.map((c) => `${c.id}:${c.label}:${(c.targets || []).join(',')}`).join('|');
    if (hostEl.dataset.sig !== sig) {
      hostEl.dataset.sig = sig;
      hostEl.innerHTML = finalChips.map((c, idx) => `<button type="button" class="smart-chip" data-sc-idx="${idx}">${safeEsc(c.label)}</button>`).join('');
      hostEl.querySelectorAll('.smart-chip').forEach((btn) => {
        btn.onclick = () => {
          const item = finalChips[Number(btn.dataset.scIdx)];
          if (!item) return;
          if (item.kind === 'git') onOpenGit?.();
          else if (item.kind === 'cross-check') {
            const fillFor = (ag) => onRunPrompt?.(`@${ag} 방금 오류 원인과 해결 방향을 검증해줘`, false);
            if (typeof openMoreMenu === 'function' && item.targets.length > 1) {
              openMoreMenu(btn, item.targets.map((ag) => ({
                label: `@${typeof providerName === 'function' ? providerName(ag) : ag} 로 교차 검증`,
                onClick: () => fillFor(ag),
              })));
            } else if (item.targets[0]) {
              fillFor(item.targets[0]);
            }
          }
          else if (item.fill) onRunPrompt?.(item.fill, false);
          else if (item.prompt) onRunPrompt?.(item.prompt, true);
        };
      });
    }
    hostEl.hidden = false;
  }

  // ---------- #7 Composer Input Intent Detection ----------
  function detectComposerIntent(text, isBusy) {
    const trimmed = String(text || '').trimStart();
    const m = /^@(claude|codex|agy)(?:\s|$)/i.exec(trimmed);
    if (m) return { mode: 'direct', agent: m[1].toLowerCase(), cls: `intent-${m[1].toLowerCase()}` };
    if (/^\/[^\s]*/.test(trimmed)) return { mode: 'slash', agent: '', cls: 'intent-slash' };
    if (isBusy && trimmed) return { mode: 'busy', agent: '', cls: 'intent-busy' };
    return { mode: 'normal', agent: '', cls: '' };
  }

  // ---------- #9 Paste Context Auto-Detect ----------
  function detectPasteIntent(text) {
    const s = String(text || '').trim();
    if (!s || s.length < 16) return null;
    if (/^https?:\/\/\S+$/i.test(s)) {
      return { label: '이 링크 분석', prefix: '이 링크 내용을 분석해서 핵심 정리해줘:\n' };
    }
    if (/(?:Error:|Exception:|Traceback|at\s+\S+:\d+:\d+|ERR_|EPERM|ENOENT|SyntaxError|TypeError)/i.test(s)) {
      return { label: '에러 원인 분석', prefix: '아래 에러의 원인을 찾고 해결 방법을 알려줘:\n' };
    }
    const lines = s.split(/\r?\n/);
    if (lines.length >= 6 && /[{};()=>]|function\s|const\s|def\s|class\s|import\s/.test(s)) {
      return { label: '코드 리뷰', prefix: '아래 코드를 리뷰하고 문제점과 개선안을 알려줘:\n' };
    }
    return null;
  }

  // ---------- #10 Floating Background Direct-Call Pill ----------
  function syncFloatingDirectPill() {
    if (!window.HUB_DIRECT_CLI) return;
    let all = {};
    try { all = JSON.parse(localStorage.getItem('ach.directCalls.v1') || '{}') || {}; } catch {}
    const curSid = typeof currentSessionId === 'function' ? currentSessionId() : '';
    const curTermKey = state?.sel?.kind === 'term' ? `term:${state.sel.id}` : '';
    const now = Date.now();
    let hit = null;
    for (const [k, arr] of Object.entries(all)) {
      if (!Array.isArray(arr)) continue;
      for (let i = arr.length - 1; i >= 0; i--) {
        const c = arr[i];
        if (!c) continue;
        const isCurrent = (curSid && (k === curSid || c.sessionId === curSid)) || (curTermKey && (k === curTermKey || `term:${c.termId}` === curTermKey));
        if (isCurrent) continue;
        const running = c.status === 'running' && window.HUB_DIRECT_CLI.hasRunning(c.sessionId || k, c.termId || '');
        const justDone = (c.status === 'done' || c.status === 'error') && c.startedAt && (now - (c.startedAt + (c.ms || 0))) < 15_000;
        if (running || justDone) {
          hit = { key: k, entry: c, running };
          break;
        }
      }
      if (hit) break;
    }

    let pill = document.getElementById('hubDirectFloat');
    if (!hit) {
      if (pill) pill.remove();
      if (directFloatTimer) { clearInterval(directFloatTimer); directFloatTimer = null; }
      return;
    }
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'hubDirectFloat';
      pill.type = 'button';
      pill.className = 'hub-direct-float';
      document.body.append(pill);
    }
    const ag = typeof providerName === 'function' ? providerName(hit.entry.agent || 'claude') : (hit.entry.agent || 'CLI');
    const sec = hit.running
      ? `${((Date.now() - (hit.entry.startedAt || hit.entry.ts || Date.now())) / 1000).toFixed(0)}초`
      : `${((hit.entry.ms || 0) / 1000).toFixed(1)}초`;
    pill.classList.toggle('is-done', !hit.running);
    pill.innerHTML = hit.running
      ? `<span class="dot busy" style="width:7px;height:7px"></span><span>@${safeEsc(ag)} 실행 중 · ${safeEsc(sec)}</span><span>↗</span>`
      : `<span>✓ @${safeEsc(ag)} 완료 (${safeEsc(sec)}) · 보기</span><span>↗</span>`;
    pill.onclick = () => {
      if (hit.entry.termId && (state?.terms || []).some((t) => String(t.id) === String(hit.entry.termId))) {
        select({ kind: 'term', id: String(hit.entry.termId) }, 'dock', true);
      } else if (hit.entry.sessionId) {
        select({ kind: 'recent', id: hit.entry.sessionId }, 'dock', true);
      }
    };
    if (hit.running && !directFloatTimer) {
      directFloatTimer = setInterval(syncFloatingDirectPill, 1000);
    } else if (!hit.running && directFloatTimer) {
      clearInterval(directFloatTimer);
      directFloatTimer = null;
      setTimeout(syncFloatingDirectPill, 15_500);
    }
  }

  // ---------- #11 Top Icon Bar Micro Status Dots / Badges ----------
  async function syncTopIconBadges({ term = null, cwd = '', sid = '' } = {}) {
    const bar = document.getElementById('bar');
    if (!bar) return;
    const termBtn = bar.querySelector('[data-dock-toggle="term"]');
    const filesBtn = bar.querySelector('[data-tab="files"]');
    const moreBtn = bar.querySelector('[data-session-views]');

    const setDot = (btn, show, tone = '') => {
      if (!btn) return;
      let dot = btn.querySelector('.bar-ico-dot');
      if (!show) { if (dot) dot.remove(); return; }
      if (!dot) { dot = document.createElement('span'); dot.className = 'bar-ico-dot'; btn.append(dot); }
      dot.className = `bar-ico-dot${tone ? ` ${tone}` : ''}`;
    };

    const needsAttention = !!(term && (['permission', 'confirmation', 'folder-trust', 'login', 'hooks-menu'].includes(term.startupBlock) || term.needsInput));
    setDot(termBtn, needsAttention, 'warn');

    const git = cwd ? await getGitReviewCached(cwd) : null;
    if (!bar.isConnected) return;
    const dirtyN = git?.ok && Array.isArray(git.files) ? git.files.length : 0;

    if (filesBtn) {
      let cnt = filesBtn.querySelector('[data-bar-art-cnt]');
      if (dirtyN > 0) {
        if (!cnt) { cnt = document.createElement('span'); cnt.className = 'seg-cnt'; cnt.dataset.barArtCnt = '1'; filesBtn.append(cnt); }
        cnt.textContent = String(dirtyN > 99 ? '99+' : dirtyN);
      } else if (cnt) {
        cnt.textContent = '';
      }
    }
    const subBusy = !!bar.querySelector('[data-ts-subagents].busy');
    setDot(moreBtn, subBusy || dirtyN > 0, subBusy ? 'warn' : 'info');
  }

  // ---------- #12 Background Session Completion Interactive Banner ----------
  function showSessionDoneBanner({ termId, title, nextState = 'idle' }) {
    if (!termId) return;
    let el = document.getElementById('hubDoneBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hubDoneBanner';
      el.className = 'hub-done-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.append(el);
    }
    const statusTxt = nextState === 'exited' ? '세션 종료됨' : '작업 완료';
    el.innerHTML = `<span class="hub-done-ico">✓</span>
      <span class="hub-done-txt"><b>${safeEsc(title || `t:${termId}`)}</b> · ${safeEsc(statusTxt)}</span>
      <button type="button" class="btn-sm primary" data-done-go>바로 보기</button>
      <button type="button" class="ghost icon-btn btn-sm" data-done-close aria-label="닫기">${(window.UI_ICO || {}).close || '✕'}</button>`;
    el.classList.add('show');
    el.querySelector('[data-done-go]').onclick = () => {
      el.classList.remove('show');
      select({ kind: 'term', id: String(termId) }, 'dock', true);
    };
    el.querySelector('[data-done-close]').onclick = () => el.classList.remove('show');
    clearTimeout(doneBannerTimer);
    doneBannerTimer = setTimeout(() => el.classList.remove('show'), 5200);
  }

  // ---------- #13 Mobile Touch Swipe on Messages (Right=Quote, Left=Copy) ----------
  function bindMessageSwipe(msgsHost) {
    if (!msgsHost || msgsHost._uxSwipeBound) return;
    msgsHost._uxSwipeBound = true;
    let startX = 0, startY = 0, activeMsg = null, locked = null, dx = 0;

    msgsHost.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const msg = e.target.closest('.msg[data-mi]');
      if (!msg || e.target.closest('pre, code, table, button, a, input, textarea')) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      activeMsg = msg;
      locked = null;
      dx = 0;
    }, { passive: true });

    msgsHost.addEventListener('touchmove', (e) => {
      if (!activeMsg || e.touches.length !== 1) return;
      const curX = e.touches[0].clientX - startX;
      const curY = e.touches[0].clientY - startY;
      if (locked === null) {
        if (Math.abs(curX) < 10 && Math.abs(curY) < 10) return;
        locked = Math.abs(curX) > Math.abs(curY) * 1.4 ? 'h' : 'v';
      }
      if (locked !== 'h') return;
      dx = Math.max(-88, Math.min(88, curX));
      activeMsg.style.transition = 'none';
      activeMsg.style.transform = `translateX(${dx * 0.65}px)`;
      activeMsg.dataset.swipeDir = dx > 42 ? 'quote' : dx < -42 ? 'copy' : '';
    }, { passive: true });

    const endSwipe = () => {
      if (!activeMsg) return;
      const msg = activeMsg;
      const finalDx = dx;
      activeMsg = null;
      locked = null;
      dx = 0;
      msg.style.transition = 'transform .18s ease';
      msg.style.transform = '';
      delete msg.dataset.swipeDir;
      if (finalDx > 52) {
        msg.querySelector('[data-quote-mi]')?.click();
      } else if (finalDx < -52) {
        msg.querySelector('[data-copy-mi]')?.click();
      }
    };
    msgsHost.addEventListener('touchend', endSwipe, { passive: true });
    msgsHost.addEventListener('touchcancel', endSwipe, { passive: true });
  }

  // ---------- #14 Account Quota Chip ----------
  function syncQuotaChip(connBar, { agent = '', accountId = '', term = null, sid = '' } = {}) {
    if (!connBar || !connBar.isConnected) return;
    const apply = (list) => {
      if (!connBar.isConnected) return;
      const existing = [...connBar.querySelectorAll('[data-ux-quota-chip]')];
      let chip = existing[0] || null;
      for (let i = 1; i < existing.length; i++) existing[i].remove();

      const cur = (list || []).find((c) => c.agent === agent && (accountId ? c.id === accountId : c.current)) || null;
      const fiveH = typeof cur?.fiveH === 'number' ? Math.round(cur.fiveH) : 0;
      const weekly = typeof cur?.weekly === 'number' ? Math.round(cur.weekly) : 0;
      const label = fiveH >= 85 ? `⚠ 5h ${fiveH}% · 계정 전환`
        : weekly >= 85 ? `⚠ 주간 ${weekly}% · 계정 전환` : '';

      if (!label) {
        if (chip) chip.remove();
        return;
      }
      if (!chip) {
        chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ghost btn-sm ux-quota-chip';
        chip.dataset.uxQuotaChip = '1';
        connBar.insertBefore(chip, connBar.querySelector('[data-chat-tools]') || null);
      }
      chip.textContent = label;
      chip.classList.add('warn');
      chip.onclick = () => {
        if (typeof switchRecommended === 'function') switchRecommended(sid || term?.sessionId || '', term?.id || '', chip);
      };
    };
    if (window.HUB_DIRECT_CLI?.getCandidates) {
      window.HUB_DIRECT_CLI.getCandidates().then(apply).catch(() => {});
    }
  }

  // ---------- #15 File Link (path:line) Hover / Long-Press Code Peek ----------
  let peekPop = null;
  let peekShowTimer = null;
  let peekHideTimer = null;

  function hidePeek() {
    clearTimeout(peekShowTimer);
    if (peekPop) peekPop.hidden = true;
  }

  async function showFilePeek(el, rawPath, lineNum, cwd) {
    if (!el || !el.isConnected || !rawPath || typeof api !== 'function') return;
    const key = `${cwd || ''}|${rawPath}`;
    let data = codeCache.get(key);
    if (!data || Date.now() - data.at > 30_000) {
      try {
        const q = new URLSearchParams({ path: rawPath });
        if (cwd) q.set('cwd', cwd);
        const r = await api(`/api/code/file?${q.toString()}`);
        if (!r?.ok || typeof r.content !== 'string') return;
        data = { at: Date.now(), content: r.content, path: r.path || rawPath };
        codeCache.set(key, data);
      } catch { return; }
    }
    if (!el.isConnected) return;
    const lines = data.content.split(/\r?\n/);
    const targetLine = Math.max(1, Math.min(lines.length, Number(lineNum) || 1));
    const start = Math.max(1, targetLine - 5);
    const end = Math.min(lines.length, targetLine + 6);
    const codeHtml = lines.slice(start - 1, end).map((ln, idx) => {
      const n = start + idx;
      const hi = n === targetLine && lineNum ? ' hi' : '';
      return `<div class="peek-ln${hi}"><span class="peek-num">${n}</span><code>${safeEsc(ln)}</code></div>`;
    }).join('');

    if (!peekPop) {
      peekPop = document.createElement('div');
      peekPop.className = 'ux-code-peek';
      peekPop.setAttribute('role', 'tooltip');
      peekPop.hidden = true;
      peekPop.addEventListener('mouseenter', () => clearTimeout(peekHideTimer));
      peekPop.addEventListener('mouseleave', () => { peekHideTimer = setTimeout(hidePeek, 180); });
      document.body.append(peekPop);
    }
    const shortName = String(data.path || rawPath).split(/[\\/]/).pop();
    const markdown = /\.md$/i.test(rawPath);
    peekPop.innerHTML = `<div class="peek-hd">
        <span class="peek-title">${safeEsc(shortName)}${lineNum ? `:${lineNum}` : ''}</span>
        <button type="button" class="ghost btn-sm" data-peek-open>${markdown ? '미리보기' : '워크스페이스 열기'}</button>
      </div>
      <div class="peek-body">${codeHtml}</div>`;
    peekPop.querySelector('[data-peek-open]').onclick = () => {
      hidePeek();
      if (markdown) return openLinkedFile(rawPath, Number(lineNum) || 0, { cwd });
      window.HUB_CODE?.open({ cwd: cwd || '', path: rawPath, line: Number(lineNum) || 0, mode: 'files' });
    };
    peekPop.hidden = false;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const pw = Math.min(480, vw - 24);
    peekPop.style.width = `${pw}px`;
    const ph = peekPop.offsetHeight || 200;
    const left = Math.max(12, Math.min(r.left, vw - pw - 12));
    const top = (r.bottom + ph + 12 < vh) ? (r.bottom + 6) : Math.max(12, r.top - ph - 6);
    peekPop.style.left = `${left}px`;
    peekPop.style.top = `${top}px`;
  }

  function bindGlobalFilePeek() {
    if (window._uxFilePeekBound) return;
    window._uxFilePeekBound = true;
    const resolveLink = (target) => target?.closest?.('.filechip[data-apath], .artlink[data-apath]');
    const getCwd = () => {
      const curTerm = state?.sel?.kind === 'term' ? (state.terms || []).find((t) => String(t.id) === String(state.sel.id)) : null;
      return curTerm?.cwd || '';
    };
    document.addEventListener('mouseover', (e) => {
      const chip = resolveLink(e.target);
      if (!chip) return;
      clearTimeout(peekHideTimer);
      clearTimeout(peekShowTimer);
      peekShowTimer = setTimeout(() => showFilePeek(chip, chip.dataset.apath, chip.dataset.aline, getCwd()), 360);
    });
    document.addEventListener('mouseout', (e) => {
      if (!resolveLink(e.target)) return;
      clearTimeout(peekShowTimer);
      peekHideTimer = setTimeout(hidePeek, 220);
    });
    // Touch long-press support
    let lpTimer = null;
    document.addEventListener('touchstart', (e) => {
      const chip = resolveLink(e.target);
      if (!chip) { if (peekPop && !peekPop.contains(e.target)) hidePeek(); return; }
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => showFilePeek(chip, chip.dataset.apath, chip.dataset.aline, getCwd()), 480);
    }, { passive: true });
    document.addEventListener('touchend', () => clearTimeout(lpTimer), { passive: true });
    document.addEventListener('touchmove', () => clearTimeout(lpTimer), { passive: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePeek(); });
  }

  // ---------- #17 Mobile LTE / Hub Reconnect Micro-Bar ----------
  function syncNetStatus(isDown) {
    const down = !!isDown || (typeof navigator !== 'undefined' && navigator.onLine === false);
    let bar = document.getElementById('hubNetBar');
    if (down) {
      lastNetDown = true;
      clearTimeout(netHideTimer);
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'hubNetBar';
        bar.className = 'hub-net-bar';
        bar.setAttribute('role', 'status');
        document.body.append(bar);
      }
      bar.className = 'hub-net-bar show down';
      bar.innerHTML = '<span class="dot busy" style="width:6px;height:6px"></span><span>연결이 불안정합니다 · 재연결 중…</span>';
      return;
    }
    if (lastNetDown) {
      lastNetDown = false;
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'hubNetBar';
        bar.className = 'hub-net-bar';
        bar.setAttribute('role', 'status');
        document.body.append(bar);
      }
      bar.className = 'hub-net-bar show ok';
      bar.innerHTML = '<span>✓ 연결 복구 · 최신 상태 동기화됨</span>';
      clearTimeout(netHideTimer);
      netHideTimer = setTimeout(() => { bar?.classList.remove('show'); }, 2600);
    }
  }

  // ---------- #18 GPU Live Mini Gauge in Session Header ----------
  async function syncGpuChip() {
    const actions = document.querySelector('#bar .session-actions');
    if (!actions || typeof api !== 'function') return;
    let data = typeof state !== 'undefined' && state.gpu || gpuCache.data;
    if (!data || (!state.gpu && Date.now() - gpuCache.at > 15_000)) {
      try {
        data = await api('/api/gpu');
        gpuCache = { at: Date.now(), data };
      } catch { return; }
    }
    if (!actions.isConnected || !data) return;
    const gpus = Array.isArray(data.gpus) ? data.gpus : [];
    const active = gpus.find((g) => Number(g.util ?? g.utilization ?? 0) >= 10) || null;
    const qBusy = Boolean(data.active?.length || data.waiting?.length);
    let chip = actions.querySelector('[data-ux-gpu-chip]');
    if (!active && !qBusy) {
      if (chip) chip.remove();
      return;
    }
    const g = active || gpus[0];
    if (!g) return;
    const util = Math.round(Number(g.util ?? g.utilization ?? 0));
    const temp = g.temp != null ? ` · ${Math.round(Number(g.temp))}°C` : '';
    const idx = g.index ?? 0;
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ghost btn-sm ux-gpu-chip';
      chip.dataset.uxGpuChip = '1';
      chip.title = 'GPU 실시간 상태 · 클릭하여 열기';
      chip.onclick = () => { if (typeof select === 'function') select({ kind: 'gpu' }); };
      actions.prepend(chip);
    }
    chip.classList.toggle('hot', Number(g.temp || 0) >= 80);
    chip.innerHTML = `<span class="dot ${util >= 10 ? 'busy' : 'idle'}" style="width:6px;height:6px"></span><span>GPU${idx} ${util}%${temp}</span>`;
  }

  // ---------- #19 Systemic Motion Engine (Shared-Element Glider, Gestures, Scroll Elevation, Micro-Interactions, Number Rolling) ----------
  const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  function bindSegmentedGlider() {
    document.addEventListener('pointerdown', (e) => {
      if (prefersReducedMotion()) return;
      const btn = e.target.closest('.seg button, .tablist button');
      if (!btn || btn.classList.contains('on') || btn.disabled) return;
      const group = btn.closest('.seg, .tablist');
      const prev = group?.querySelector('button.on');
      if (!prev || prev === btn) return;
      const fromRect = prev.getBoundingClientRect();
      if (!fromRect.width) return;
      requestAnimationFrame(() => {
        if (!btn.isConnected || !btn.classList.contains('on')) return;
        const toRect = btn.getBoundingClientRect();
        if (!toRect.width) return;
        const dx = fromRect.left - toRect.left;
        const sx = Math.max(0.5, Math.min(2, fromRect.width / toRect.width));
        if (Math.abs(dx) < 2 && Math.abs(sx - 1) < 0.05) return;
        btn.animate(
          [
            { transform: `translateX(${dx}px) scaleX(${sx})`, opacity: 0.78 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        );
      });
    }, true);
  }

  function bindToastSwipe() {
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const toastEl = e.target.closest('.toast-item');
      if (!toastEl || toastEl.classList.contains('toast-out')) return;
      drag = { el: toastEl, id: e.pointerId, x0: e.clientX, t0: performance.now(), dx: 0, moved: false };
      toastEl.style.willChange = 'transform, opacity';
      try { toastEl.setPointerCapture(e.pointerId); } catch {}
    });
    document.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < 6) return;
      drag.moved = true;
      drag.dx = dx;
      const damp = dx < 0 ? dx * 0.35 : dx;
      const op = Math.max(0.25, 1 - Math.abs(damp) / 220);
      drag.el.style.transition = 'none';
      drag.el.style.transform = `translateX(${damp}px)`;
      drag.el.style.opacity = String(op);
    });
    const finish = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { el, dx, t0, moved } = drag;
      drag = null;
      el.style.willChange = '';
      if (!moved) return;
      const dt = Math.max(16, performance.now() - t0);
      const vel = dx / dt;
      if (dx > 72 || vel > 0.45) {
        if (!prefersReducedMotion()) {
          el.animate(
            [{ transform: el.style.transform, opacity: el.style.opacity || '1' }, { transform: 'translateX(120%)', opacity: 0 }],
            { duration: 150, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
          );
          setTimeout(() => el.remove(), 145);
        } else {
          el.remove();
        }
      } else {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
        if (!prefersReducedMotion()) {
          el.animate(
            [{ transform: `translateX(${dx < 0 ? dx * 0.35 : dx}px)` }, { transform: 'none' }],
            { duration: 240, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
          );
        }
      }
    };
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
  }

  function bindScrollElevation() {
    document.addEventListener('scroll', (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const scrolled = target.scrollTop > 8;
      if (target.id === 'view' || target.classList.contains('chat-scroll') || target.classList.contains('scroll')) {
        document.getElementById('bar')?.classList.toggle('is-scrolled', scrolled);
      } else if (target.classList.contains('drw-body')) {
        target.closest('.drw-panel')?.querySelector('.drw-head')?.classList.toggle('is-scrolled', scrolled);
      }
    }, { capture: true, passive: true });
  }

  function bindMicroInteractions() {
    document.addEventListener('click', (e) => {
      if (prefersReducedMotion()) return;
      const fav = e.target.closest('.fav');
      if (fav) {
        fav.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(0.92)' }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
        );
        return;
      }
      const copyLabel = '복사';
      const copyBtn = e.target.closest(`[data-copy], .code-copy, button[aria-label*="${CSS.escape(copyLabel)}"]`);
      if (copyBtn && !copyBtn.disabled) {
        copyBtn.animate(
          [{ transform: 'scale(0.88)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
          { duration: 200, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)' },
        );
      }
    }, true);
  }

  const usageNumPrev = new Map();
  const usageNumRafs = new WeakMap();
  function bindUsageNumberRolling() {
    const view = typeof document?.getElementById === 'function' ? document.getElementById('view') : null;
    if (!view || typeof MutationObserver !== 'function') return;
    const roll = (el, from, to, suffix) => {
      if (usageNumRafs.has(el)) cancelAnimationFrame(usageNumRafs.get(el));
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / 240);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = `${Math.round(from + (to - from) * eased)}${suffix}`;
        if (p < 1 && el.isConnected) usageNumRafs.set(el, requestAnimationFrame(tick));
        else { el.textContent = `${to}${suffix}`; usageNumRafs.delete(el); }
      };
      usageNumRafs.set(el, requestAnimationFrame(tick));
    };
    const obs = new MutationObserver(() => {
      if (state?.sel?.kind !== 'usage' || prefersReducedMotion()) return;
      for (const el of view.querySelectorAll('.ucard-big')) {
        const card = el.closest('.ucard');
        const key = card?.querySelector('.uh b')?.textContent?.trim();
        const m = key && /^(-?\d+)(%)$/.exec(el.textContent.trim());
        if (!m) continue;
        const next = Number(m[1]);
        const prev = usageNumPrev.get(key);
        usageNumPrev.set(key, next);
        if (prev !== undefined && prev !== next) roll(el, prev, next, m[2]);
      }
    });
    obs.observe(view, { childList: true, subtree: true });
  }

  // Global listeners
  bindGlobalFilePeek();
  bindSegmentedGlider();
  bindToastSwipe();
  bindScrollElevation();
  bindMicroInteractions();
  bindUsageNumberRolling();
  window.addEventListener('offline', () => syncNetStatus(true));
  window.addEventListener('online', () => syncNetStatus(false));

  return {
    drafts,
    seen,
    updateFloatingChip,
    summarizeLiveAction,
    buildToolGroupSummaryHTML,
    openToolFile,
    buildTurnFooterHTML,
    hydrateTurnCheckpoints,
    invalidateGit: (cwd) => gitCache.delete(String(cwd).toLowerCase()),
    syncQuestionRail,
    toggleQuestionToc,
    closeQuestionToc,
    syncSmartFollowups,
    detectComposerIntent,
    detectPasteIntent,
    syncFloatingDirectPill,
    syncTopIconBadges,
    showSessionDoneBanner,
    bindMessageSwipe,
    syncQuotaChip,
    showFilePeek,
    hidePeek,
    syncNetStatus,
    syncGpuChip,
  };
})();
