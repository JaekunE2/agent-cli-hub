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
      label = `작업 중${shortAct} · 보기`;
    } else if (deferred) {
      html = `<span>최근 변경 보기</span>${icoDown}`;
      label = '최근 변경 보기 · 맨 아래로 이동';
    } else if (hasMore) {
      html = `${icoDown}<span>최신 대화</span>`;
      label = '최신 대화 · 맨 아래로 이동';
    } else {
      html = `${icoDown}<span>최하단</span>`;
      label = '최하단 · 대화 끝으로 이동';
    }
    if (btn.dataset.chipSig !== html) {
      btn.dataset.chipSig = html;
      btn.innerHTML = html;
      btn.setAttribute('aria-label', label);
      btn.title = label;
      if (newReplies) window.hubSakuga?.feedback?.(btn,'unread');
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
    if (!Array.isArray(toolBuf) || !toolBuf.length) return {};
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
    return {
      badges: badges.length ? `<span class="tg-badges">${badges.join('')}</span>` : '',
      links: fileChips ? `<div class="tg-files">${fileChips}</div>` : '',
    };
  }

  // ---------- #4 & #16 Turn Completion Summary Footer + Checkpoint Actions ----------
  const diffSigns = '<span class="diff-counts" aria-hidden="true"><b>+</b> <b>-</b></span>';
  function changedFiles(git) {
    if (Array.isArray(git.files)) return git.files.length;
    return new Set([...(git.staged || []), ...(git.unstaged || []), ...(git.untracked || [])]
      .map(file => file.path).filter(Boolean)).size;
  }
  function buildTurnFooterHTML({ elapsedMs = 0, toolCount = 0, hasEdits = false, gi = -1, ts = '', editedFiles = null, testStatus = '' }) {
    const fileList = Array.isArray(editedFiles) ? editedFiles.filter(Boolean) : [];
    if (!toolCount && !fileList.length && !testStatus && elapsedMs < 3000) return '';
    const bits = [];
    if (elapsedMs >= 1000 && elapsedMs < 3600_000) {
      bits.push(`${(elapsedMs / 1000).toFixed(1)}초`);
    }
    if (toolCount > 0) bits.push(`도구 ${toolCount}건`);
    const proof = [];
    if (fileList.length > 0) {
      proof.push(`<span class="badge turn-proof-pill" title="${safeEsc(fileList.slice(0, 10).join('\n'))}">파일 ${fileList.length}개 수정</span>`);
    } else if (hasEdits) {
      proof.push('<span class="badge turn-proof-pill">파일 수정됨</span>');
    }
    if (testStatus === 'pass') proof.push('<span class="badge ok turn-proof-pill">테스트 통과</span>');
    else if (testStatus === 'fail') proof.push('<span class="badge warn turn-proof-pill">테스트 실패</span>');
    const diffBtn = (hasEdits || fileList.length > 0)
      ? `<button type="button" class="ghost btn-sm" data-turn-open-diff aria-label="변경 내용 보기">${diffSigns} 변경</button>`
      : '';
    return `<div class="turn-ux-foot" data-turn-gi="${gi}" data-turn-ts="${safeEsc(ts)}" data-turn-edits="${hasEdits ? '1' : '0'}">
      <span class="turn-ux-meta">✓ 완료${bits.length ? ` · ${safeEsc(bits.join(' · '))}` : ''}${proof.length ? ` ${proof.join(' ')}` : ''}</span>
      <span class="turn-ux-acts" data-turn-ck-host>${diffBtn}</span>
    </div>`;
  }

  function extractPlanSteps(text) {
    const raw = String(text || '');
    if (!raw.trim()) return [];
    const lines = raw.split(/\r?\n/);
    const checkboxSteps = [];
    const numberedSteps = [];
    let inFence = false;
    for (const line of lines) {
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) continue;
      const cb = /^\s*[-*]\s+\[\s\]\s+(.{3,200})$/.exec(line);
      if (cb) { checkboxSteps.push(cb[1].replace(/\*\*|`/g, '').trim()); continue; }
      const num = /^\s*\d{1,2}[.)]\s+(.{4,200})$/.exec(line);
      if (num) numberedSteps.push(num[1].replace(/\*\*|`/g, '').trim());
    }
    if (checkboxSteps.length >= 2) return checkboxSteps.slice(0, 12);
    const hasPendingAsk = /(?:진행할까요|실행할까요|적용할까요|진행해볼까요|수정할까요|구현할까요|골라주시면|선택해\s*주시면|원하시는\s*(?:번호|항목)|말씀해\s*주시면|원하시면\s*(?:바로|진행|적용)|승인해\s*주시면|\b(?:shall\s+i|would\s+you\s+like\s+me\s+to|ready\s+to\s+proceed|approve\s+this\s+plan|confirm\s+to\s+proceed)\b)/i.test(raw); const hasPlanHeading = /(?:실행\s*계획|구현\s*계획|작업\s*계획|수정\s*계획|진행\s*계획|적용\s*계획|다음\s*단계|체크리스트|개선안|할\s*일\s*목록|\b(?:implementation\s+plan|action\s+plan|execution\s+plan|next\s+steps|todo\s+list)\b)/i.test(raw); const isCompletedReport = /(?:^|\n)\s*#{1,4}\s*(?:적용\s*내용|변경\s*내용|수정\s*내용|구현\s*내용|검증\s*결과|완료\s*요약|작업\s*결과)/i.test(raw) || (/(?:완료했습니다|적용했습니다|수정했습니다|구현했습니다|검증했습니다|반영했습니다)/.test(raw) && !/(?:다음\s*단계|남은\s*작업|추가로\s*진행)/.test(raw)); const actionableSteps = numberedSteps.filter((s) => !/(?:완료됨|통과|PASS\b|적용됨|수정됨|반영됨)$/.test(s)); const hasPlanCue = hasPendingAsk && hasPlanHeading && !isCompletedReport && actionableSteps.length >= 2;
    if (hasPlanCue) return actionableSteps.slice(0, 12);
    return [];
  }

  function buildPlanChecklistHTML(text, gi = -1) {
    const steps = extractPlanSteps(text);
    if (!steps.length) return '';
    return `<details class="plan-check-card" data-plan-card="${gi}">
      <summary>계획 체크리스트 (${steps.length}단계) — 선택 항목만 실행</summary>
      <div class="plan-check-list">${steps.map((s, idx) => `<label class="plan-check-item"><input type="checkbox" checked data-plan-idx="${idx}" data-plan-text="${safeEsc(s)}"><span>${safeEsc(s)}</span></label>`).join('')}</div>
      <div class="plan-check-acts">
        <button type="button" class="btn-sm" data-plan-stage="${gi}">선택 항목 입력창에 넣기</button>
        <button type="button" class="primary btn-sm" data-plan-run="${gi}">선택 항목 바로 실행</button>
      </div>
    </details>`;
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

  const turnActions = new WeakMap();
  async function hydrateTurnCheckpoints(msgsHost, cwd, sid) {
    const previous = turnActions.get(msgsHost);
    turnActions.delete(msgsHost);
    if (!msgsHost || !cwd) return;
    const footers = [...msgsHost.querySelectorAll('.turn-ux-foot')];
    if (!footers.length) return;
    // Keep the same turn's controls in place while Git refreshes in the background.
    const lastFooter = footers.at(-1);
    const actions = new Map();
    for (const ft of footers) {
      const { turnGi, turnTs, turnEdits } = ft.dataset;
      const key = JSON.stringify([turnGi, turnTs, turnEdits, ft === lastFooter]);
      const slot = ft.querySelector('[data-turn-ck-host]');
      const saved = previous?.cwd === cwd && previous.sid === sid && previous.actions.get(key);
      if (saved && saved !== slot) slot.replaceWith(saved);
      actions.set(key, saved || slot);
    }
    turnActions.set(msgsHost, { cwd, sid, actions });
    const git = await getGitReviewCached(cwd);
    if (!lastFooter.isConnected || !git?.ok) return;
    const checkpoints = Array.isArray(git.checkpoints) ? git.checkpoints : [];
    const dirtyCount = changedFiles(git);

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
        const label = `변경 파일 ${dirtyCount}개`;
        btns.push(`<button type="button" class="ghost btn-sm turn-ux-btn" data-ux-open-diff="1" aria-label="${label}" title="${label}"><span>${diffSigns} ${label}</span><span class="turn-compact">${diffSigns} ${dirtyCount}개</span></button>`);
      }
      if (matchedCk?.id) {
        const label = '↺ 이 시점으로 복구';
        btns.push(`<button type="button" class="ghost btn-sm turn-ux-btn" data-ux-restore-ck="${safeEsc(matchedCk.id)}" aria-label="${label}" title="${safeEsc(matchedCk.label || '체크포인트 복구')}"><span>${label}</span><span class="turn-compact">복구</span></button>`);
      }
      const html = btns.join('');
      if (host._checkpointHTML === html) continue;
      host._checkpointHTML = html;
      host.innerHTML = html;
      if (btns.length) {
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

  // Question rail. Assistant output can grow the transcript without adding a question.
  const qCache = new Map();
  async function fetchFullQuestions(sid, total, latest) {
    if (!sid || typeof api !== 'function') return null;
    const hit = qCache.get(sid);
    if (hit?.pending) return hit.pending;
    if (hit && total >= hit.total && latest <= (hit.questions.at(-1)?.gi ?? -1)
        && Date.now() - hit.at < 20000) return hit;
    const rec = { total, questions: hit?.questions || [], at: 0 };
    qCache.delete(sid);
    if (qCache.size >= 12) qCache.delete(qCache.keys().next().value);
    qCache.set(sid, rec);
    rec.pending = api('/api/transcript/questions?id=' + encodeURIComponent(sid)).then(res => {
      if (res?.ok && Array.isArray(res.questions)) {
        rec.total = Number(res.total) || total;
        rec.questions = res.questions;
        rec.at = Date.now();
      }
      return rec;
    }).catch(() => hit || null).finally(() => { delete rec.pending; });
    return rec.pending;
  }

  async function syncQuestionRail(container, msgsHost, { sid = '', total = 0 } = {}) {
    if (!container || !msgsHost) return;
    const shell = container.closest('.chat-shell');
    if (!shell) return;

    const users = msgsHost.querySelectorAll('.msg.user[data-gi]');
    const latest = Number(users[users.length - 1]?.dataset.gi ?? -1);
    const request = container._railRequest = {};
    let full = sid ? await fetchFullQuestions(sid, total, latest) : null;
    if (!container.isConnected || request !== container._railRequest) return;
    if (sid && full?.at && latest >= full.total && total > full.total) {
      full = await fetchFullQuestions(sid, total, latest);
      if (!container.isConnected || request !== container._railRequest) return;
    }
    let questions = full?.questions || [];
    let totalMsgs = Math.max(full?.total || 0, total || container._chatMsgTotal || 0);
    if (!questions.length) {
      questions = [...users].map((el) => ({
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
      if (rail.classList.contains('scrubbing')) return;
      rail.querySelectorAll('.chat-q-dot').forEach((d) => d.classList.toggle('on', d === bestDot));
    };
    updateActiveDot();

    if (!rail._uxScrubBound) {
      rail._uxScrubBound = true;
      let tipEl = null;
      let dragging = false;
      let startY = null;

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
        const dots = rail.querySelectorAll('.chat-q-dot');
        const first = dots[0];
        const top = rail.getBoundingClientRect().top + rail.clientTop + first.offsetTop + first.offsetHeight/2;
        const span = Math.max(1, dots[dots.length - 1].offsetTop - first.offsetTop);
        if (startY !== null && Math.abs(clientY - startY) > 4) startY = null;
        const ratio = Math.max(0, Math.min(1, ((startY ?? clientY) - top) / span));
        // Tap the displayed question. Drag continuously through the omitted ones.
        const idx = dragging && startY === null ? Math.round(ratio * (qs.length - 1))
          : Number(dots[Math.round(ratio * (dots.length - 1))].dataset.qIdx);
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
        const old = rail.querySelector('.chat-q-dot.on');
        if (old !== bestDot) {
          for (const a of rail.getAnimations({subtree:true})) if (a.id === 'sk-question') a.cancel();
          window.hubSakuga?.traceDot?.(bestDot, old);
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
        startY = e.clientY;
        rail.classList.add('scrubbing');
        try { rail.setPointerCapture(e.pointerId); } catch {}
        pickAtY(e.clientY);
      });
      rail.addEventListener('pointermove', (e) => {
        if (dragging || e.pointerType === 'mouse') pickAtY(e.clientY);
      });
      rail.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        const idx = pickAtY(e.clientY);
        dragging = false;
        startY = null;
        rail.classList.remove('scrubbing');
        try { rail.releasePointerCapture(e.pointerId); } catch {}
        hideTip();
        commitJump(idx);
      });
      rail.addEventListener('pointercancel', () => {
        dragging = false;
        startY = null;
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
        if (!container._railFrame) container._railFrame = requestAnimationFrame(() => {
          container._railFrame = 0;
          if (rEl.isConnected) updateActiveDot();
        });
      }, { passive: true });
    }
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
    if (!hostEl.isConnected || hostEl.closest('.chat-reply-bar')?.querySelector('[data-chat-prompt]')?.value.trim()) return;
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
      ? `<span class="dot busy" style="width:7px;height:7px"></span><span>@${safeEsc(ag)} 실행 중 · ${safeEsc(sec)}</span><span>${window.UI_ICO.arrowUpRight}</span>`
      : `<span>${window.UI_ICO.check} @${safeEsc(ag)} 완료 (${safeEsc(sec)}) · 보기</span><span>${window.UI_ICO.arrowUpRight}</span>`;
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

    const needsAttention = !!(term && !term.startupHandling && (['conversation-lock', 'permission', 'confirmation', 'folder-trust', 'login', 'hooks-menu'].includes(term.startupBlock) || term.needsInput));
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
    el.classList.add('show'); window.hubVfx?.notify?.(nextState === 'input' || nextState === 'approval' ? 'approval' : 'done', el);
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
    const trigger = 52;
    let startX = 0, startY = 0, activeMsg = null, locked = null, dx = 0;

    msgsHost.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { endSwipe(false); return; }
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
        if (locked === 'h') activeMsg.style.setProperty('--swipe-y', (startY - activeMsg.getBoundingClientRect().top) + 'px');
      }
      if (locked !== 'h') return;
      dx = Math.max(-88, Math.min(88, curX));
      activeMsg.style.transition = 'none';
      activeMsg.style.transform = `translateX(${dx * 0.65}px)`;
      const action = dx > trigger ? 'quote' : dx < -trigger ? 'copy' : '';
      if (action !== (activeMsg.dataset.swipeDir || ''))
        window.hubSakuga?.swipe?.(activeMsg,dx,e.touches[0].clientY,!!action);
      activeMsg.dataset.swipeDir = action;
    }, { passive: true });

    const endSwipe = (commit, touch) => {
      if (!activeMsg) return;
      const msg = activeMsg;
      const finalDx = commit ? dx : 0;
      activeMsg = null;
      locked = null;
      dx = 0;
      msg.style.transition = window.hubMotion?.reduced() ? 'none' : 'transform .18s ease';
      msg.style.transform = '';
      delete msg.dataset.swipeDir;
      msg.style.removeProperty('--swipe-y');
      if (finalDx > trigger) {
        msg.querySelector('[data-quote-mi]')?.click();
      } else if (finalDx < -trigger) {
        const button = msg.querySelector('[data-copy-mi]');
        if (!button) return;
        button._swipePoint = {x:(touch?.clientX ?? startX + finalDx) + scrollX, y:(touch?.clientY ?? startY) + scrollY};
        try { button.click(); } finally { delete button._swipePoint; }
      }
    };
    msgsHost.addEventListener('touchend', e => endSwipe(true, e.changedTouches?.[0]), { passive: true });
    msgsHost.addEventListener('touchcancel', () => endSwipe(false), { passive: true });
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

  // Shared hint for dynamically rendered controls. Keep native titles on touch.
  let hintTarget, hintText, hintTimer, hintNode, hintAnchor, stopHint;
  const mutedTitles=new Map();
  function muteTitle(el) {
    if (!el?.title) return;
    mutedTitles.set(el,el.title);
    el.title='';
  }
  function releaseHintAnchor() {
    if (hintAnchor?.hasAttribute('aria-describedby') && hintNode) {
      const ids=(hintAnchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id=>id && id!==hintNode.id);
      if (ids.length) hintAnchor.setAttribute('aria-describedby',ids.join(' '));
      else hintAnchor.removeAttribute('aria-describedby');
    }
    for (const [node,text] of mutedTitles) if (node.getAttribute('title')==='') node.title=text;
    mutedTitles.clear();
    hintTarget = hintAnchor = null;
  }
  function dismissHint() {
    clearTimeout(hintTimer);
    stopHint?.();
    stopHint=null;
    releaseHintAnchor();
    hintNode?.remove();
  }
  function describeHint(el,tip,session) {
    hintAnchor=session ? el.querySelector('.srow-open,.m-row-t,.hd .t') || el : el;
    const ids=hintAnchor.getAttribute('aria-describedby') || '';
    hintAnchor.setAttribute('aria-describedby',(ids+' '+tip.id).trim());
  }
  function hintSessionRow(node,titled) {
    const row=typeof sessionRowSelector==='string' && node?.closest(sessionRowSelector);
    if (!row || (titled && titled!==row && !titled.matches('.ag-ico,.srow-tag,.srow-model,.branch,.branch-src')) ||
        node.closest('.srow-end,.m-row-end,button:not(.srow-open,.m-row-t,.t),[role=button]') ||
        row.matches('.card') && !node.closest('.hd')) return null;
    return row;
  }
  function placeHint(el,tip,session) {
    const r=el.getBoundingClientRect(), w=tip.offsetWidth;
    const right=session && r.right+w+16<=innerWidth;
    const left=session && !right && r.left>=w+16;
    const below=innerHeight-r.bottom;
    if (session) {
      tip.classList.remove('compact');
      const room=right || left ? innerHeight : Math.max(r.top,below);
      if (tip.scrollHeight+18>room) tip.classList.add('compact');
    }
    const h=tip.offsetHeight;
    const x=right ? r.right+8 : left ? r.left-w-8 : r.left+(r.width-w)/2;
    const y=right || left ? r.top+(r.height-h)/2 :
      below>=h+16 || below>r.top ? r.bottom+8 : r.top-h-8;
    tip.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
    tip.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
  }
  function showSessionHint(el,tip,event) {
    const info=sessionHintInfo(el);
    const {target}=info;
    tip.classList.add('session-hint');
    tip.innerHTML='<strong></strong><div class="hint-progress" hidden></div><dl></dl>';
    function populate({name,fields}) {
      tip.firstChild.textContent=name || '';
      tip.lastChild.innerHTML=fields.map(([label,value])=>
        `<dt>${safeEsc(label)}</dt><dd>${safeEsc(value)}</dd>`).join('');
    }
    populate(info);
    const details=tip.querySelector('.hint-progress');
    // A sidebar redraw replaces rows even when the pointer hasn't moved.
    const root=el.closest('#side,#view');
    const keyboard=event.type==='focusin';
    const move=e=>{event=e;};
    if (!keyboard) root.addEventListener('pointermove',move);
    const observer=new MutationObserver(()=>{
      if (el.isConnected) return;
      const node=keyboard ? document.activeElement : document.elementFromPoint(event.clientX,event.clientY);
      const titled=node?.closest('[title]');
      const next=hintSessionRow(node,titled);
      const replacement=next && sessionHintInfo(next);
      if (replacement?.key!==info.key || JSON.stringify(replacement.target)!==JSON.stringify(target)) return dismissHint();
      paintRowProgress(next);
      releaseHintAnchor();
      hintTarget=el=next;
      if (!keyboard) {muteTitle(el);muteTitle(titled);}
      describeHint(el,tip,true);
      populate(replacement);
      placeHint(el,tip,true);
    });
    observer.observe(root,{subtree:true,childList:true});
    let percent;
    function paintRowProgress(row) {
      if (percent == null) row.style.removeProperty('--task-done');
      else row.style.setProperty('--task-done', percent + '%');
    }
    const stop=target && window.ChatProgress?.watch(target,(data,offline)=>{
      if (!el.isConnected || hintTarget!==el) return;
      details.hidden=!data.enabled;
      percent=null;
      if (data.enabled) {
        const {row,status,label}=progressSummary(data,offline);
        const number=row?.percent;
        const known=Number.isInteger(number) && number>=0 && number<=100;
        if (known) percent=number;
        const text=status==='running' && !row.confirming && !known ? '진행률 보고 대기' : label;
        details.dataset.status=status || 'idle';
        details.innerHTML=`<div><b>SMART</b><span>${safeEsc(text)}</span>${known?`<strong>AI 추정 ${number}%</strong>`:''}</div>
          ${known?`<div class="smart-meter" role="progressbar" aria-label="AI 작업 진행률" aria-valuenow="${number}"><i style="width:${number}%"></i></div>`:''}
          ${row?.message?`<p><span class="smart-tag"></span> ${safeEsc(progressText(row.message))}</p>`:''}`;
        if(row?.message)paintProgressTag(details.querySelector('.smart-tag'),progressPhase(row.message,number));
      } else details.replaceChildren();
      paintRowProgress(el);
      placeHint(el,tip,true);
    });
    stopHint=()=>{el.style.removeProperty('--task-done');observer.disconnect();root.removeEventListener('pointermove',move);stop?.();};
  }
  function bindHints() {
    function reveal(e) {
      if (e.pointerType === 'touch' || e.buttons || (e.type === 'pointerover' && !matchMedia('(any-hover: hover)').matches)) return;
      const keyboard = e.type === 'focusin';
      if (keyboard && !e.target.matches(':focus-visible')) return;
      const titled=e.target.closest('[title]');
      const session=hintSessionRow(e.target,titled);
      const el=session || titled;
      if (el === hintTarget) { if (session && !keyboard) muteTitle(titled); return; }
      dismissHint();
      if (!session && (!el?.title?.trim?.() || el.matches('input,textarea,iframe,option,.srow[data-key^="term:"],.srow[data-key^="recent:"]') || el.closest('.xterm,[contenteditable=true]'))) return;
      hintTarget = el;
      hintText = el.title;
      if (!keyboard) {
        muteTitle(el);
        if (session) muteTitle(titled);
      }
      hintTimer = setTimeout(() => {
        if (!el.isConnected || el.title && el.title !== hintText || el.matches('[aria-expanded=true][aria-haspopup]')) return dismissHint();
        const tip = hintNode ||= document.createElement('div');
        tip.className = 'hub-hint';
        tip.setAttribute('role','tooltip');
        tip.textContent = session?'':hintText;
        tip.id='hubControlHint';
        (el.closest('dialog[open],[role="dialog"]') || document.querySelector('main') || document.body).append(tip);
        describeHint(el,tip,session);
        if (session) showSessionHint(el,tip,e);
        placeHint(el,tip,session);
      }, keyboard ? 240 : 420);
    }
    document.addEventListener('pointerover',reveal);
    document.addEventListener('focusin',reveal);
    document.addEventListener('pointerout',e=>{
      if (hintTarget && !(e.relatedTarget instanceof Node && hintTarget.contains(e.relatedTarget))) dismissHint();
    });
    document.addEventListener('focusout',dismissHint);
    document.addEventListener('pointerdown',dismissHint,true);
    document.addEventListener('click',dismissHint,true);
    document.addEventListener('scroll',dismissHint,true);
    document.addEventListener('keydown',e=>{ if (e.key==='Escape') dismissHint(); });
    window.addEventListener('resize',dismissHint);
    window.addEventListener('blur',dismissHint);
  }

  // File link hover / long-press code preview.
  let peekPop = null;
  let peekRequest = 0;
  let peekShowTimer = null;
  let peekHideTimer = null;

  function hidePeek() {
    peekRequest++;
    clearTimeout(peekShowTimer);
    if (peekPop) peekPop.hidden = true;
  }

  async function showFilePeek(el, rawPath, lineNum, cwd) {
    if (!el || !el.isConnected || !rawPath || typeof api !== 'function') return;
    const request = ++peekRequest;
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
    if (!el.isConnected || request !== peekRequest) return;
    if (hintTarget === el) dismissHint();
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
      if (!chip || resolveLink(e.relatedTarget) === chip) return;
      clearTimeout(peekHideTimer);
      clearTimeout(peekShowTimer);
      peekShowTimer = setTimeout(() => showFilePeek(chip, chip.dataset.apath, chip.dataset.aline, getCwd()), 360);
    });
    document.addEventListener('mouseout', (e) => {
      const chip = resolveLink(e.target);
      if (!chip || resolveLink(e.relatedTarget) === chip) return;
      peekRequest++;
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
    document.addEventListener('scroll', e => { if (!peekPop?.contains(e.target)) hidePeek(); }, true);
    window.addEventListener('blur', hidePeek);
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
      bar.innerHTML = '<span>✓ 연결 복구 · 최신 상태 동기화됨</span>'; window.hubVfx?.notify?.('reconnect', bar);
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
  const prefersReducedMotion = () => window.hubMotion.reduced();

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
    document.addEventListener('change', ({ target }) => {
      if (!target.matches?.('input[type=checkbox]:checked') || prefersReducedMotion()) return;
      target.animate?.([{ scale: '0.9' }, { scale: '1.15' }, { scale: '1' }],
        { duration: 180, easing: 'ease-out' });
    }, true);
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
  bindHints();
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
    extractPlanSteps,
    buildPlanChecklistHTML,
    hydrateTurnCheckpoints,
    invalidateGit: (cwd) => gitCache.delete(String(cwd).toLowerCase()),
    syncQuestionRail,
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
