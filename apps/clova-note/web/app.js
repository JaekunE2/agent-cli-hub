'use strict';

const $ = (s, root = document) => root.querySelector(s);
const mobileLayout = matchMedia('(max-width: 820px)');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  status: null,
  notes: [],
  filter: 'all',
  query: '',
  selectedFile: '',
  detail: null,
  activeTab: 'transcript',
  speakerFilter: '',
  transcriptQuery: '',
  editingSpeakers: false,
  remoteNotes: [],
};

let batchPollTimer = null;
let noteRequest = 0;

let toastTimer = null;
function showToast(msg, ms = 3500, danger = false) {
  const el = $('#toast');
  const host = $('dialog[open]') || document.body;
  if (el.parentElement !== host) host.append(el);
  el.textContent = msg;
  el.classList.toggle('danger', Boolean(danger));
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

async function withButtonBusy(button, label, action) {
  const previous = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = label;
  try {
    return await action();
  } finally {
    button.textContent = previous;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

function bindModal(dialog) {
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-modal]')) dialog.close();
  });
  dialog.addEventListener('close', () => {
    const toast = $('#toast', dialog);
    if (toast) document.body.append(toast);
  });
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (event) => {
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => { pressedOutside = outside(event); });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && outside(event)) dialog.close();
    });
  }
}

function setActiveOption(selector, isActive) {
  document.querySelectorAll(selector).forEach((button) => {
    const active = isActive(button);
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
}

function speakerLabel(id, speakerMap) {
  const mapped = speakerMap && speakerMap[id];
  return mapped ? `${mapped} (화자 ${id})` : `화자 ${id}`;
}

function highlightText(text, query) {
  const q = String(query || '').trim();
  if (!q) return esc(text);
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  let out = '';
  let idx = 0;
  while (true) {
    const found = lower.indexOf(qLower, idx);
    if (found < 0) {
      out += esc(text.slice(idx));
      break;
    }
    out += esc(text.slice(idx, found)) + `<mark class="hl">${esc(text.slice(found, found + q.length))}</mark>`;
    idx = found + q.length;
  }
  return out;
}

function renderStatus() {
  const st = state.status;
  if (!st) return;
  const badge = $('#connBadge');
  badge.classList.remove('ok', 'warn');
  if (st.hasSession) {
    badge.classList.add('ok');
    badge.innerHTML = `<span class="dot"></span><span>연결됨 · 노트 ${st.localNoteCount}건</span>`;
  } else {
    badge.classList.add('warn');
    badge.innerHTML = '<span class="dot"></span><span>로그인 필요</span>';
  }
  $('#setupBanner').hidden = Boolean(st.hasSession);
  $('#sumCliSelect').value = st.summaryCli || 'codex';
  renderSyncButton();

  const batchBtn = $('#btnBatchSum');
  const bs = st.batchSummary || {};
  const unsummarized = Number(st.unsummarizedCount || 0);
  if (bs.running) {
    batchBtn.hidden = false;
    batchBtn.disabled = true;
    const processed = bs.done + bs.failed + (bs.skipped || 0);
    batchBtn.textContent = `일괄 요약 중 (${processed}/${bs.total})…`;
    if (!batchPollTimer) batchPollTimer = setTimeout(pollBatch, 2500);
  } else {
    batchBtn.disabled = false;
    batchBtn.hidden = unsummarized <= 0;
    batchBtn.textContent = `일괄 요약 (${unsummarized})`;
  }
}

async function pollBatch() {
  try {
    await loadStatus();
    const batch = state.status.batchSummary;
    if (!batch.running) {
      await refreshNotes();
      const skipped = batch.skipped ? ` · 건너뜀 ${batch.skipped}건` : '';
      showToast(`일괄 AI 요약 완료 · 성공 ${batch.done}건 · 실패 ${batch.failed}건${skipped}`, 4000, Boolean(batch.failed));
    }
  } catch {
    // An unavailable status response can be retried on the next poll.
  } finally {
    batchPollTimer = state.status?.batchSummary?.running ? setTimeout(pollBatch, 2500) : null;
  }
}

function renderSyncButton() {
  const button = $('#btnSync');
  if (button.hasAttribute('aria-busy')) return;
  button.disabled = Boolean(state.status?.syncing);
  button.textContent = button.disabled ? '동기화 중…' : '지금 동기화';
}

function renderNoteList() {
  const host = $('#noteList');
  let list = state.notes;
  if (state.filter === 'summary') list = list.filter((n) => n.hasSummary);
  else if (state.filter === 'unsummarized') list = list.filter((n) => !n.hasSummary);
  $('#listMeta').textContent = `Vault 노트 ${list.length}건${state.status?.lastSyncAt ? ` · 마지막 동기화 ${new Date(state.status.lastSyncAt).toLocaleTimeString()}` : ''}`;
  if (!list.length) {
    host.innerHTML = '<div class="empty-state" style="padding:20px 10px"><p class="empty-sub">표시할 노트가 없습니다.</p></div>';
    return;
  }
  host.innerHTML = list.map((n) => {
    const active = n.filename === state.selectedFile ? ' active' : '';
    return `<button type="button" class="note-row${active}" data-file="${esc(n.filename)}" role="option" aria-selected="${Boolean(active)}">
      <div class="note-row-title">${esc(n.title)}</div>
      <div class="note-row-sub">
        <span>${esc(n.date || '-')}</span>
        ${n.duration ? `<span>${esc(n.duration)}</span>` : ''}
        ${n.speakers?.length ? `<span class="pill">화자 ${n.speakers.length}명</span>` : ''}
        ${n.audioFile ? '<span class="pill">녹음</span>' : ''}
        ${n.hasSummary ? '<span class="pill accent">요약</span>' : ''}
        ${n.edited ? '<span class="pill" title="수동 편집 보호됨">편집됨</span>' : ''}
      </div>
    </button>`;
  }).join('');
}

function renderTranscriptPanel() {
  const d = state.detail;
  const tHost = $('#tabTranscript');
  if (!d) return;
  if (!d.segments?.length) {
    tHost.innerHTML = '<div class="empty-state"><p class="empty-sub">파싱된 화자 발화가 없습니다. 원본 Markdown 탭을 확인하세요.</p></div>';
    return;
  }

  const speakerOrder = [];
  for (const seg of d.segments) {
    const sp = seg.speaker || '미지정';
    if (!speakerOrder.includes(sp)) speakerOrder.push(sp);
  }
  const speakerMap = d.speakerMap || {};
  const tq = state.transcriptQuery.trim().toLowerCase();
  const filtered = d.segments.filter((seg) => {
    const sp = seg.speaker || '미지정';
    if (state.speakerFilter && sp !== state.speakerFilter) return false;
    if (tq && !seg.text.toLowerCase().includes(tq) && !speakerLabel(sp, speakerMap).toLowerCase().includes(tq)) return false;
    return true;
  });

  const groups = [];
  for (const seg of filtered) {
    const sp = seg.speaker || '미지정';
    const last = groups[groups.length - 1];
    if (last && last.speaker === sp) last.items.push(seg);
    else groups.push({ speaker: sp, items: [seg] });
  }

  const chips = [
    `<button type="button" class="spk-chip${!state.speakerFilter ? ' active' : ''}" data-spk="">전체 (${d.segments.length})</button>`,
    ...speakerOrder.map((sp) => {
      const cnt = d.segments.filter((s) => (s.speaker || '미지정') === sp).length;
      const active = state.speakerFilter === sp ? ' active' : '';
      return `<button type="button" class="spk-chip${active}" data-spk="${esc(sp)}">${esc(speakerLabel(sp, speakerMap))} (${cnt})</button>`;
    }),
  ].join('');

  const mapPanel = state.editingSpeakers ? `<form id="speakerMapForm" class="speaker-map-panel">
    <div class="group-title">화자 이름 지정 (전사 뷰어와 AI 요약에 반영됩니다)</div>
    <div class="speaker-map-grid">
      ${speakerOrder.map((sp) => `<label class="field">
        <span>화자 ${esc(sp)}</span>
        <input type="text" data-spk-input="${esc(sp)}" value="${esc(speakerMap[sp] || '')}" placeholder="예: 홍길동">
      </label>`).join('')}
    </div>
    <div class="speaker-map-actions">
      <button type="button" id="btnCancelSpkMap" class="btn ghost sm">취소</button>
      <button type="submit" class="btn primary sm">화자 이름 저장</button>
    </div>
  </form>` : '';

  const bodyHtml = groups.length
    ? groups.map((g) => {
        const ci = speakerOrder.indexOf(g.speaker) % 5;
        return `<div class="spk-group">
          <div class="spk-head spk-c${ci}">${esc(speakerLabel(g.speaker, speakerMap))}</div>
          ${g.items.map((it) => `<div class="seg-line"><span class="seg-clock">${esc(it.clock)}</span><span>${highlightText(it.text, state.transcriptQuery)}</span></div>`).join('')}
        </div>`;
      }).join('')
    : '<div class="empty-state" style="padding:24px"><p class="empty-sub">조건에 맞는 발화가 없습니다.</p></div>';

  tHost.innerHTML = `<div class="transcript-tools">
    <div class="spk-filter-row">${chips}</div>
    <div class="transcript-search-wrap">
      <input id="transcriptSearchInput" type="search" value="${esc(state.transcriptQuery)}" placeholder="전사 내용 검색" aria-label="전사 내용 검색">
      <button type="button" id="btnToggleSpkMap" class="btn sm">${state.editingSpeakers ? '닫기' : '화자 이름 지정'}</button>
    </div>
  </div>${mapPanel}${bodyHtml}`;

  tHost.querySelectorAll('.spk-chip[data-spk]').forEach((b) => {
    b.onclick = () => {
      state.speakerFilter = b.dataset.spk || '';
      renderTranscriptPanel();
    };
  });
  const searchEl = $('#transcriptSearchInput', tHost);
  if (searchEl) {
    searchEl.oninput = (e) => {
      const pos = e.target.selectionStart;
      state.transcriptQuery = e.target.value;
      renderTranscriptPanel();
      const nextEl = $('#transcriptSearchInput', tHost);
      if (nextEl) { nextEl.focus(); try { nextEl.setSelectionRange(pos, pos); } catch {} }
    };
  }
  const toggleBtn = $('#btnToggleSpkMap', tHost);
  if (toggleBtn) {
    toggleBtn.onclick = () => {
      state.editingSpeakers = !state.editingSpeakers;
      renderTranscriptPanel();
    };
  }
  const cancelMapBtn = $('#btnCancelSpkMap', tHost);
  if (cancelMapBtn) {
    cancelMapBtn.onclick = () => { state.editingSpeakers = false; renderTranscriptPanel(); };
  }
  const mapForm = $('#speakerMapForm', tHost);
  if (mapForm) {
    mapForm.onsubmit = async (e) => {
      e.preventDefault();
      const nextMap = {};
      mapForm.querySelectorAll('input[data-spk-input]').forEach((inp) => {
        const val = inp.value.trim();
        if (val) nextMap[inp.dataset.spkInput] = val;
      });
      try {
        await api('/api/note/meta', { method: 'POST', body: { file: d.filename, speakerMap: nextMap } });
        if (state.selectedFile === d.filename) state.editingSpeakers = false;
        showToast('화자 이름을 저장했습니다');
        await refreshNotes();
      } catch (err) {
        showToast(err.message, 4000, true);
      }
    };
  }
}

function renderDetail() {
  const d = state.detail;
  $('#detailEmpty').hidden = Boolean(d);
  $('#detailView').hidden = !d;
  if (!d) return;

  $('#titleEditForm').hidden = true;
  $('.title-edit-row').hidden = false;
  $('#detailTitle').textContent = d.title;
  const metaBits = [
    d.meta?.date || d.meta?.created || '',
    d.meta?.duration || '',
    `발화 ${d.segments?.length || 0}건`,
    d.filename,
  ].filter(Boolean);
  $('#detailMeta').textContent = metaBits.join(' · ');
  const kws = Array.isArray(d.meta?.keywords) ? d.meta.keywords : [];
  $('#detailKeywords').innerHTML = kws.map((k) => `<span class="pill">#${esc(k)}</span>`).join('');

  renderSummaryButton();

  const audioBar = $('#detailAudioBar');
  const audioEl = $('#detailAudio');
  if (d.audioFile) {
    const src = `api/recording?file=${encodeURIComponent(d.audioFile)}`;
    if (audioEl.getAttribute('src') !== src) audioEl.setAttribute('src', src);
    audioBar.hidden = false;
  } else {
    audioEl.removeAttribute('src');
    audioBar.hidden = true;
  }

  renderTranscriptPanel();

  // Summary tab
  const sHost = $('#tabSummary');
  if (d.summary?.markdown) {
    const by = d.summary.meta?.summarized_by ? `생성 CLI: ${d.summary.meta.summarized_by}` : '';
    const at = d.summary.meta?.summarized_at ? ` · ${new Date(d.summary.meta.summarized_at).toLocaleString()}` : '';
    sHost.innerHTML = `<div class="summary-meta">${esc(by + at)}</div><div class="summary-box">${esc(d.summary.markdown)}</div>`;
  } else {
    sHost.innerHTML = '<div class="empty-state"><p class="empty-title">아직 AI 요약이 없습니다</p><p class="empty-sub">우측 상단의 <b>AI 요약 생성</b> 버튼을 누르면 핵심 논의·결정사항·할 일을 Markdown으로 저장합니다.</p></div>';
  }

  // Raw markdown tab
  $('#tabMarkdown').innerHTML = `<pre class="md-box">${esc(d.markdown || '')}</pre>`;
  applyTab();
}

function renderSummaryButton() {
  const button = $('#btnSummarize');
  if (!state.detail || button.hasAttribute('aria-busy')) return;
  button.disabled = Boolean(state.detail.summarizing);
  button.textContent = button.disabled ? 'AI 요약 중…' : (state.detail.summary ? 'AI 요약 재생성' : 'AI 요약 생성');
}

function applyTab() {
  setActiveOption('.tab[data-tab]', (button) => button.dataset.tab === state.activeTab);
  $('#tabTranscript').hidden = state.activeTab !== 'transcript';
  $('#tabSummary').hidden = state.activeTab !== 'summary';
  $('#tabMarkdown').hidden = state.activeTab !== 'markdown';
}

async function loadStatus() {
  state.status = await api('/api/status');
  renderStatus();
}

async function loadNotes() {
  const query = state.query;
  const qs = query ? `?q=${encodeURIComponent(query)}` : '';
  const r = await api(`/api/notes${qs}`);
  if (query !== state.query) return;
  state.notes = r.notes || [];
  renderNoteList();
  if (!state.selectedFile && state.notes.length) {
    await openNote(state.notes[0].filename);
  }
}

async function refreshNotes({ status = false, detail = true } = {}) {
  const selectedFile = state.selectedFile;
  await Promise.all([loadNotes(), status ? loadStatus() : null]);
  if (detail && selectedFile && selectedFile === state.selectedFile) await openNote(selectedFile);
}

async function openNote(filename) {
  const request = ++noteRequest;
  if (state.selectedFile !== filename) {
    state.speakerFilter = '';
    state.transcriptQuery = '';
    state.editingSpeakers = false;
  }
  state.selectedFile = filename;
  renderNoteList();
  try {
    const detail = await api(`/api/note?file=${encodeURIComponent(filename)}`);
    if (request !== noteRequest) return false;
    state.detail = detail;
    renderDetail();
    return true;
  } catch (err) {
    if (request === noteRequest) showToast(err.message, 4000, true);
    return false;
  }
}

function openSettings() {
  const st = state.status || {};
  $('#cfgNaverId').value = '';
  $('#cfgNaverPw').value = '';
  $('#cfgNaverId').placeholder = st.hasCredentials ? `저장됨 (${st.naverIdMasked}) · 변경 시 입력` : '네이버 ID 입력';
  $('#cfgNaverPw').placeholder = st.hasCredentials ? '저장됨 · 변경 시 입력' : '네이버 비밀번호 입력';
  $('#cfgVaultOut').value = st.vaultOut || '';
  $('#cfgAutoSync').value = String(st.autoSyncMin ?? 0);
  $('#cfgSummaryCli').value = st.summaryCli || 'codex';
  $('#cfgPython').value = st.pythonExe || 'python';
  $('#cfgAutoSum').checked = Boolean(st.autoSummarizeOnSync);
  $('#pwStatus').textContent = st.playwrightReady
    ? 'Playwright 준비됨'
    : 'Playwright 미설치 (pip install playwright && playwright install chromium)';
  if (!$('#settingsModal').open) $('#settingsModal').showModal();
}

async function triggerSync() {
  try {
    await withButtonBusy($('#btnSync'), '동기화 중…', async () => {
      const r = await api('/api/sync', { method: 'POST', body: { limit: 20 } });
      const rows = r.results || [];
      const saved = rows.filter((x) => x.status === 'saved').length;
      const skipped = rows.filter((x) => x.status === 'skipped_edited').length;
      showToast(`동기화 완료 · 저장 ${saved}건${skipped ? ` · 편집 보호 ${skipped}건` : ''} (총 ${rows.length}건)`);
      await refreshNotes({ status: true });
    });
  } catch (err) {
    if (/세션|로그인|401/i.test(err.message)) openSettings();
    showToast(err.message, 5000, true);
    await loadStatus().catch(() => {});
  } finally {
    renderSyncButton();
  }
}

async function runAuth(mode) {
  const btn = mode === 'seed' ? $('#btnSeedLogin') : $('#btnAutoLogin');
  try {
    await withButtonBusy(btn, mode === 'seed' ? '브라우저 로그인 대기 중…' : '갱신 중…', async () => {
      const r = await api(mode === 'seed' ? '/api/auth/seed' : '/api/auth/auto', { method: 'POST' });
      if (r.hasSession) $('#settingsModal').close();
      showToast(r.message || '네이버 클로바노트 로그인 완료');
      await loadStatus();
    });
  } catch (err) {
    showToast(err.message, 6000, true);
  }
}

document.querySelectorAll('dialog').forEach(bindModal);
$('#btnSync').onclick = triggerSync;
$('#btnSettings').onclick = openSettings;
$('#btnBannerSetup').onclick = openSettings;

$('#btnVaultOpen').onclick = async () => {
  try {
    await api('/api/open-vault', { method: 'POST' });
    showToast('Hub가 실행 중인 Windows PC에서 폴더를 엽니다');
  }
  catch (err) { showToast(err.message, 4000, true); }
};

$('#btnSeedLogin').onclick = () => runAuth('seed');
$('#btnAutoLogin').onclick = () => runAuth('auto');

$('#settingsForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/config', {
      method: 'POST',
      body: {
        naverId: $('#cfgNaverId').value.trim(),
        naverPw: $('#cfgNaverPw').value.trim(),
        vaultOut: $('#cfgVaultOut').value.trim(),
        autoSyncMin: Number($('#cfgAutoSync').value || 0),
        autoSummarizeOnSync: Boolean($('#cfgAutoSum').checked),
        summaryCli: $('#cfgSummaryCli').value,
        pythonExe: $('#cfgPython').value.trim(),
      },
    });
    showToast('설정을 저장했습니다');
    await refreshNotes({ status: true, detail: false });
  } catch (err) {
    showToast(err.message, 5000, true);
  }
};

$('#btnEditTitle').onclick = () => {
  if (!state.detail) return;
  $('#titleEditInput').value = state.detail.title || '';
  $('.title-edit-row').hidden = true;
  $('#titleEditForm').hidden = false;
  $('#titleEditInput').focus();
};

$('#btnCancelTitle').onclick = () => {
  $('#titleEditForm').hidden = true;
  $('.title-edit-row').hidden = false;
};

$('#titleEditForm').onsubmit = async (e) => {
  e.preventDefault();
  if (!state.detail) return;
  const title = $('#titleEditInput').value.trim();
  if (!title) return showToast('제목을 입력하세요', 3000, true);
  try {
    await api('/api/note/meta', { method: 'POST', body: { file: state.detail.filename, title } });
    showToast('노트 제목을 변경했습니다');
    await refreshNotes();
  } catch (err) {
    showToast(err.message, 4000, true);
  }
};

$('#btnBatchSum').onclick = async () => {
  try {
    const r = await api('/api/notes/summarize-batch', {
      method: 'POST',
      body: { cli: $('#sumCliSelect').value, limit: 10 },
    });
    if (!r.started) return showToast(r.message || '미요약 노트가 없습니다');
    showToast(`일괄 AI 요약 시작 (${r.total}건)`);
    await loadStatus();
  } catch (err) {
    showToast(err.message, 5000, true);
  }
};

$('#btnRemoteSync').onclick = async () => {
  $('#remoteModal').showModal();
  $('#remoteCount').textContent = '';
  $('#remoteList').innerHTML = '<div class="empty-state" style="padding:20px"><p class="empty-sub">원격 클로바노트 목록을 불러오는 중…</p></div>';
  try {
    const r = await api('/api/notes/remote?limit=50');
    state.remoteNotes = r.notes || [];
    $('#remoteCount').textContent = `총 ${state.remoteNotes.length}건 · 미수집 ${state.remoteNotes.filter((n) => !n.synced).length}건`;
    $('#remoteList').innerHTML = state.remoteNotes.length
      ? state.remoteNotes.map((n) => `<label class="remote-row">
          <input type="checkbox" class="remote-chk" value="${esc(n.id)}"${n.synced ? '' : ' checked'}>
          <div class="remote-row-info">
            <div class="remote-row-title">${esc(n.title || '(제목 없음)')}</div>
            <div class="remote-row-sub">
              <span>${esc(n.date || '-')}</span>
              ${n.duration ? `<span>${esc(n.duration)}</span>` : ''}
              <span>${n.synced ? '<span class="pill accent">동기화됨</span>' : '<span class="pill">미수집</span>'}</span>
            </div>
          </div>
        </label>`).join('')
      : '<div class="empty-state" style="padding:20px"><p class="empty-sub">원격 노트가 없습니다.</p></div>';
  } catch (err) {
    $('#remoteList').innerHTML = `<div class="empty-state" style="padding:20px"><p class="empty-sub">${esc(err.message)}</p></div>`;
  }
};

$('#btnSelectUnsynced').onclick = () => {
  const byId = new Map(state.remoteNotes.map((n) => [String(n.id), n]));
  document.querySelectorAll('.remote-chk').forEach((chk) => {
    const item = byId.get(chk.value);
    chk.checked = Boolean(item && !item.synced);
  });
};
$('#btnSyncSelected').onclick = async () => {
  const ids = [...document.querySelectorAll('.remote-chk:checked')].map((c) => c.value).filter(Boolean);
  if (!ids.length) return showToast('동기화할 노트를 선택하세요', 3000, true);
  try {
    await withButtonBusy($('#btnSyncSelected'), '동기화 중…', async () => {
      const r = await api('/api/sync', {
        method: 'POST',
        body: { noteIds: ids, force: Boolean($('#chkForceRemote').checked) },
      });
      const saved = (r.results || []).filter((x) => x.status === 'saved').length;
      $('#remoteModal').close();
      showToast(`선택 동기화 완료 · 저장 ${saved}건 (요청 ${ids.length}건)`);
      await refreshNotes({ status: true });
    });
  } catch (err) {
    showToast(err.message, 5000, true);
  }
};

$('#btnSendHub').onclick = async () => {
  if (!state.detail) return;
  $('#hubModeSelect').value = state.detail.summary ? 'summary' : 'transcript';
  const sel = $('#hubTargetSelect');
  sel.innerHTML = '<option value="new">새 Hub 작업 세션 열기</option>';
  try {
    const r = await api('/api/hub/sessions');
    const sessions = r.sessions || [];
    if (sessions.length) {
      sel.innerHTML = sessions.map((s) => `<option value="${esc(s.id)}">[t:${esc(s.id)} · ${esc(s.kind || 'term')}] ${esc(s.title)}${s.busy ? ' (작업 중)' : ''}</option>`).join('')
        + '<option value="new">+ 새 Hub 작업 세션 열기</option>';
    }
  } catch {}
  $('#hubNewKindWrap').hidden = sel.value !== 'new';
  if (!$('#hubModal').open) $('#hubModal').showModal();
};
$('#hubTargetSelect').onchange = () => {
  $('#hubNewKindWrap').hidden = $('#hubTargetSelect').value !== 'new';
};
$('#hubForm').onsubmit = async (e) => {
  e.preventDefault();
  if (!state.detail) return;
  const target = $('#hubTargetSelect').value;
  try {
    await withButtonBusy($('#btnSubmitHub'), '전달 중…', async () => {
      const r = await api('/api/hub/send', {
        method: 'POST',
        body: {
          file: state.detail.filename,
          mode: $('#hubModeSelect').value,
          termId: target === 'new' ? '' : target,
          newKind: $('#hubNewKindSelect').value,
          instruction: $('#hubInstruction').value.trim(),
        },
      });
      $('#hubModal').close();
      showToast(`Hub 세션(t:${r.termId || '?'})으로 전달했습니다`);
    });
  } catch (err) {
    showToast(err.message, 5000, true);
  }
};

$('#btnLogs').onclick = async () => {
  $('#logsModal').showModal();
  try {
    const r = await api('/api/logs');
    const logs = r.logs || [];
    $('#logsList').innerHTML = logs.length
      ? logs.map((l) => `<div class="log-row ${esc(l.level || 'info')}">
          <span class="log-time">${esc(new Date(l.at).toLocaleTimeString())}</span>
          <span class="log-tag">${esc(l.tag)}</span>
          <span>${esc(l.message)}</span>
        </div>`).join('')
      : '<div class="empty-state" style="padding:20px"><p class="empty-sub">아직 기록된 실행 로그가 없습니다.</p></div>';
  } catch (err) {
    $('#logsList').innerHTML = `<div class="empty-state" style="padding:20px"><p class="empty-sub">${esc(err.message)}</p></div>`;
  }
};

let searchTimer = null;
$('#searchInput').oninput = (e) => {
  state.query = e.target.value.trim();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { void loadNotes(); }, 180);
};

document.querySelectorAll('.seg-btn[data-filter]').forEach((b) => {
  b.onclick = () => {
    state.filter = b.dataset.filter;
    setActiveOption('.seg-btn[data-filter]', (button) => button === b);
    renderNoteList();
  };
});

$('#noteList').onclick = async (e) => {
  const row = e.target.closest('.note-row[data-file]');
  if (!row || !(await openNote(row.dataset.file))) return;
  $('.workspace').classList.add('show-detail');
  if (mobileLayout.matches) {
    $('.detail-pane').scrollTop = 0;
    $('#btnBackToNotes').focus({ preventScroll: true });
  }
};

$('#btnBackToNotes').onclick = () => {
  $('.workspace').classList.remove('show-detail');
  ($('.note-row.active') || $('#searchInput')).focus();
};

document.querySelectorAll('.tab[data-tab]').forEach((b) => {
  b.onclick = () => {
    state.activeTab = b.dataset.tab;
    applyTab();
  };
});

$('#btnCopyMd').onclick = async () => {
  if (!state.detail?.markdown) return;
  try {
    await navigator.clipboard.writeText(state.detail.markdown);
    showToast('원본 Markdown을 복사했습니다');
  } catch {
    showToast('클립보드 복사에 실패했습니다', 3000, true);
  }
};

$('#btnSummarize').onclick = async () => {
  const file = state.detail?.filename;
  if (!file) return;
  try {
    await withButtonBusy($('#btnSummarize'), 'AI 요약 중…', async () => {
      await api('/api/note/summarize', {
        method: 'POST',
        body: { file, cli: $('#sumCliSelect').value },
      });
      showToast('AI 요약을 저장했습니다');
      if (state.selectedFile === file) state.activeTab = 'summary';
      await refreshNotes({ status: true });
    });
  } catch (err) {
    showToast(err.message, 5000, true);
  } finally {
    renderSummaryButton();
  }
};

// Direct microphone recording & Vault ingest
const rec = {
  recorder: null,
  stream: null,
  chunks: [],
  timerId: null,
  meterRaf: 0,
  audioCtx: null,
  elapsedSec: 0,
  paused: false,
  discarded: false,
  mimeType: '',
  starting: false,
  saving: false,
  pending: null,
};

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function updateRecordUi(mode) {
  const active = mode === 'recording' || mode === 'paused';
  const btnTop = $('#btnRecord');
  btnTop.classList.toggle('recording', active);
  btnTop.querySelector('span:last-child').textContent = active ? fmtClock(rec.elapsedSec) : '녹음';
  $('#recTimer').textContent = fmtClock(rec.elapsedSec);

  const badge = $('#recStateBadge');
  badge.classList.remove('ok', 'warn');
  if (mode === 'recording') {
    badge.classList.add('warn');
    badge.innerHTML = '<span class="dot"></span><span>녹음 중</span>';
  } else if (mode === 'paused') {
    badge.innerHTML = '<span class="dot"></span><span>일시정지</span>';
  } else if (mode === 'uploading') {
    badge.classList.add('ok');
    badge.innerHTML = '<span class="dot"></span><span>저장 · 전사 중…</span>';
  } else {
    badge.innerHTML = '<span class="dot"></span><span>대기 중</span>';
  }

  const start = $('#btnStartRecord');
  const reason = recordingBlockReason();
  $('#recHint').textContent = mode === 'retry' ? '저장하지 못했습니다. 녹음이 남아 있으니 다시 저장하세요.'
    : (reason || '마이크 권한을 허용한 뒤 녹음을 시작하세요. 완료 시 Vault에 저장합니다.');
  start.hidden = active || mode === 'uploading' || mode === 'retry';
  start.disabled = rec.starting || Boolean(reason);
  $('#btnPauseRecord').hidden = !active;
  $('#btnPauseRecord').textContent = mode === 'paused' ? '재개' : '일시정지';
  $('#btnStopRecord').hidden = !active && mode !== 'retry';
  $('#btnStopRecord').disabled = mode === 'uploading';
  $('#btnStopRecord').textContent = mode === 'retry' ? '다시 저장' : '완료 및 적재';
  if (!active) $('#recMeterFill').style.width = '0%';
}

function cleanupRecordStreams() {
  clearInterval(rec.timerId);
  rec.timerId = null;
  if (rec.meterRaf) cancelAnimationFrame(rec.meterRaf);
  rec.meterRaf = 0;
  if (rec.audioCtx) { try { void rec.audioCtx.close(); } catch {} rec.audioCtx = null; }
  if (rec.stream) { rec.stream.getTracks().forEach((t) => t.stop()); rec.stream = null; }
  rec.recorder = null;
}

function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

function recordingBlockReason() {
  if (!window.isSecureContext) return '휴대폰 마이크를 사용하려면 Hub의 HTTPS 주소로 다시 열어주세요.';
  if (!state.status?.recordingAvailable) return '녹음이 지원되는 Clova Note Vault 서버를 시작한 후 화면을 새로고침하세요.';
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return '이 브라우저는 마이크 녹음을 지원하지 않습니다.';
  }
  return '';
}

async function startRecording() {
  if (recordingBlockReason() || rec.starting || rec.recorder || rec.pending) return;
  rec.starting = true;
  $('#btnStartRecord').disabled = true;
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!$('#recordModal').open) {
      cleanupRecordStreams();
      return;
    }
    rec.mimeType = pickAudioMime();
    rec.recorder = rec.mimeType ? new MediaRecorder(rec.stream, { mimeType: rec.mimeType }) : new MediaRecorder(rec.stream);
    rec.recorder.start(1000);
  } catch (err) {
    cleanupRecordStreams();
    const msg = err.name === 'NotAllowedError'
      ? '브라우저의 사이트 설정에서 이 Hub의 마이크 권한을 허용하세요.'
      : (err.name === 'NotFoundError' ? '연결된 마이크 장치를 찾을 수 없습니다.' : `마이크 오류: ${err.message}`);
    showToast(msg, 6000, true);
    return;
  } finally {
    rec.starting = false;
    $('#btnStartRecord').disabled = false;
  }

  rec.chunks = [];
  rec.elapsedSec = 0;
  rec.paused = false;
  rec.discarded = false;
  rec.recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) rec.chunks.push(e.data); };
  rec.recorder.onstop = async () => {
    const chunks = rec.chunks;
    const durationSec = rec.elapsedSec;
    const mime = rec.recorder?.mimeType || rec.mimeType || 'audio/webm';
    const discarded = rec.discarded;
    cleanupRecordStreams();
    if (discarded || !chunks.length) {
      updateRecordUi('idle');
      return;
    }
    rec.pending = { blob: new Blob(chunks, { type: mime }), durationSec, mime };
    rec.chunks = [];
    await saveRecording();
  };

  // Live microphone level meter
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      rec.audioCtx = new AC();
      const src = rec.audioCtx.createMediaStreamSource(rec.stream);
      const analyser = rec.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!rec.recorder || rec.recorder.state === 'inactive') return;
        if (!rec.paused) {
          analyser.getByteTimeDomainData(buf);
          let peak = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = Math.abs(buf[i] - 128) / 128;
            if (v > peak) peak = v;
          }
          $('#recMeterFill').style.width = `${Math.min(100, Math.round(peak * 220))}%`;
        } else {
          $('#recMeterFill').style.width = '0%';
        }
        rec.meterRaf = requestAnimationFrame(tick);
      };
      rec.meterRaf = requestAnimationFrame(tick);
    }
  } catch {}

  rec.timerId = setInterval(() => {
    if (!rec.paused) {
      rec.elapsedSec += 1;
      updateRecordUi('recording');
    }
  }, 1000);
  updateRecordUi('recording');
}

async function saveRecording() {
  if (!rec.pending || rec.saving) return;
  rec.saving = true;
  updateRecordUi('uploading');
  try {
    const { blob, mime, durationSec } = rec.pending;
    const qs = new URLSearchParams({ title: $('#recTitleInput').value.trim(), durationSec: String(durationSec), mime });
    const res = await fetch(`api/record/upload?${qs}`, { method: 'POST', headers: { 'content-type': mime }, body: blob });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || data.ok === false) throw new Error(data.error || '녹음 적재 실패');
    rec.pending = null;
    $('#recordModal').close();
    $('#recTitleInput').value = '';
    showToast(data.sttAvailable
      ? `녹음 및 전사 완료 (발화 ${data.segmentCount}건)`
      : '녹음 오디오와 노트를 Vault에 저장했습니다');
    state.selectedFile = data.filename;
    await refreshNotes({ status: true });
    $('.workspace').classList.add('show-detail');
  } catch (err) {
    showToast(err.message, 6000, true);
  } finally {
    rec.saving = false;
    updateRecordUi(rec.pending ? 'retry' : 'idle');
  }
}

function closeRecordModal() {
  if (rec.saving) return;
  if ((rec.recorder || rec.pending) && !window.confirm('저장하지 않은 녹음을 버리시겠습니까?')) return;
  if (rec.recorder && rec.recorder.state !== 'inactive') {
    rec.discarded = true;
    rec.recorder.stop();
  }
  rec.pending = null;
  $('#recordModal').close();
  updateRecordUi('idle');
}

$('#btnRecord').onclick = () => {
  updateRecordUi(rec.pending ? 'retry' : 'idle');
  $('#recordModal').showModal();
};
$('#btnCloseRecord').onclick = closeRecordModal;
$('#btnCancelRecord').onclick = closeRecordModal;
$('#recordModal').addEventListener('cancel', (e) => { e.preventDefault(); closeRecordModal(); });
$('#btnStartRecord').onclick = startRecording;
$('#btnPauseRecord').onclick = () => {
  if (!rec.recorder || rec.recorder.state === 'inactive') return;
  if (rec.paused) {
    rec.recorder.resume();
    rec.paused = false;
    updateRecordUi('recording');
  } else {
    rec.recorder.pause();
    rec.paused = true;
    updateRecordUi('paused');
  }
};
$('#btnStopRecord').onclick = () => {
  if (rec.pending) return void saveRecording();
  if (rec.recorder && rec.recorder.state !== 'inactive') {
    rec.discarded = false;
    rec.recorder.stop();
  }
};

$('#btnRetranscribe').onclick = async () => {
  const file = state.detail?.filename;
  if (!file) return;
  try {
    await withButtonBusy($('#btnRetranscribe'), '재전사 중…', async () => {
      const r = await api('/api/note/transcribe', { method: 'POST', body: { file } });
      showToast(`로컬 재전사 완료 (발화 ${r.segmentCount}건)`);
      await refreshNotes();
    });
  } catch (err) {
    showToast(err.message, 5000, true);
  }
};

(async () => {
  try {
    await loadStatus();
    await loadNotes();
  } catch (err) {
    showToast(err.message || '초기화 실패', 5000, true);
  }
})();
