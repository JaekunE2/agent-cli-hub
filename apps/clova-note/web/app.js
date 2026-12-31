'use strict';

const $ = (s, root = document) => root.querySelector(s);
const mobileLayout = matchMedia('(max-width: 820px)');
document.addEventListener('toggle', event => {
  if (event.target.matches('dialog[open]')) {
    event.target.querySelector('[data-dialog-focus]:enabled')?.focus({ preventScroll: true });
  }
}, true);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  status: null,
  notes: [],
  filter: 'all',
  query: '',
  selectedFile: '',
  detail: null,
  activeTab: 'transcript',
  summaryProvider: 'hub',
  speakerFilter: '',
  transcriptQuery: '',
  editingSpeakers: false,
  remoteNotes: [],
  selecting: false,
  checkedNotes: new Set(),
  managingNotes: false,
};

let batchPollTimer = null;
let noteRequest = 0;
let listRequest = 0;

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
    badge.innerHTML = '<span class="dot"></span><span>연결됨</span>';
  } else {
    badge.classList.add('warn');
    badge.innerHTML = '<span class="dot"></span><span>로그인 필요</span>';
  }
  $('#setupBanner').hidden = Boolean(st.hasSession);
  $('.seg-btn[data-filter="hidden"]').hidden = !st.noteVisibilityAvailable;
  $('#btnSelectNotes').hidden = !st.noteVisibilityAvailable;
  $('#btnTrashSelected').hidden = !st.vaultTrashAvailable;
  $('#sumCliSelect').value = st.summaryCli || 'codex';
  renderSyncButton();
  renderCloudJobs();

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
    batchBtn.textContent = `Hub 일괄 요약 (${unsummarized})`;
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
  button.textContent = button.disabled ? '동기화 중…' : '동기화';
}

function visibleNotes() {
  const viewingHidden = state.filter === 'hidden';
  let list = state.notes.filter((n) => (n.hiddenFromList === true) === viewingHidden);
  if (state.filter === 'summary') list = list.filter((n) => n.hasSummary);
  else if (state.filter === 'unsummarized') list = list.filter((n) => !n.hasSummary);
  return list;
}

function renderSelection(list = visibleNotes()) {
  const current = new Set(list.map(note => note.filename));
  for (const file of state.checkedNotes) if (!current.has(file)) state.checkedNotes.delete(file);
  const count = state.checkedNotes.size;
  const busy = state.managingNotes;
  const toggle = $('#btnSelectNotes');
  toggle.textContent = state.selecting ? '선택 종료' : '선택';
  toggle.setAttribute('aria-pressed', String(state.selecting));
  toggle.disabled = busy;
  $('#searchInput').disabled = busy;
  for (const check of document.querySelectorAll('.note-check')) check.disabled = busy;
  $('#noteSelection').hidden = !state.selecting;
  const selectAll = $('#selectVisibleNotes');
  selectAll.checked = count > 0 && count === list.length;
  selectAll.indeterminate = count > 0 && count < list.length;
  selectAll.disabled = busy || !list.length;
  $('#selectedNoteCount').textContent = count + '개 선택';
  const hiding = state.filter !== 'hidden';
  const visibility = $('#btnHideSelected');
  visibility.textContent = hiding ? '숨기기' : '목록에 복원';
  setButtonHelp(visibility, hiding ? '선택한 노트를 목록에서 숨깁니다.\n파일은 보관됩니다.' : '선택한 노트를 Vault 목록에 다시 표시합니다.');
  visibility.disabled = $('#btnTrashSelected').disabled = busy || !count;
}

function renderNoteList() {
  const host = $('#noteList');
  const list = visibleNotes();
  $('#listMeta').textContent = list.length + '개 노트';
  renderSelection(list);
  if (!list.length) {
    host.innerHTML = '<div class="empty-state" style="padding:20px 10px"><p class="empty-sub">표시할 노트가 없습니다.</p></div>';
    return;
  }
  host.innerHTML = list.map((n) => {
    const active = !state.selecting && n.filename === state.selectedFile ? ' active' : '';
    const preview = /^(새로운 노트|새 노트|무제|\(제목 없음\))$/.test(n.title) ? n.preview : '';
    const check = state.selecting ? `<input type="checkbox" class="note-check" data-check="${esc(n.filename)}"
      aria-label="${esc(n.title)} 선택"${state.checkedNotes.has(n.filename) ? ' checked' : ''}${state.managingNotes ? ' disabled' : ''}>` : '';
    return `<div class="note-entry">${check}<button type="button" class="note-row${active}" data-file="${esc(n.filename)}" aria-current="${Boolean(active)}">
      <div class="note-row-title">${esc(n.title)}</div>
      ${preview ? `<div class="note-row-preview">${esc(preview)}</div>` : ''}
      <div class="note-row-sub">
        <span>${esc(n.date || '-')}</span>
        ${n.duration ? `<span>${esc(n.duration)}</span>` : ''}
        ${n.hasSummary ? '<span class="pill accent">요약</span>' : ''}
      </div>
    </button></div>`;
  }).join('');
}

function renderTranscriptPanel() {
  const d = state.detail;
  const tHost = $('#tabTranscript');
  if (!d) return;
  if (!d.segments?.length) {
    tHost.innerHTML = '<div class="empty-state"><p class="empty-title">표시할 전사가 없습니다</p><p class="empty-sub">저장된 내용은 원본 Markdown에서 확인할 수 있습니다.</p></div>';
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
    d.segments?.length ? `발화 ${d.segments.length}건` : '전사 없음',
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

  renderSummaryPanel();
  $('#tabMarkdown').innerHTML = '<pre class="md-box">' + esc(d.markdown || '') + '</pre>';
  applyTab();
}

function activeSummary() {
  return state.summaryProvider === 'naver' ? state.detail?.naverSummary : state.detail?.summary;
}

function renderSummaryPanel() {
  const d = state.detail;
  const sHost = $('#summaryContent');
  const summary = activeSummary();
  const native = state.summaryProvider === 'naver';
  const url = summary?.meta?.source_url || d.naverSummaryUrl;
  const naverUrl = url && /^https:\/\/clovanote\.naver\.com\/w\/[a-z0-9_-]+\/note-detail\/[a-z0-9_-]+$/i.test(url)
    ? url : 'https://clovanote.naver.com/';
  const source = native ? '<a href="' + esc(naverUrl) + '" target="_blank" rel="noopener noreferrer">네이버에서 열기</a>' : '';
  if (summary?.markdown) {
    const by = native ? '네이버 클로바노트' : (summary.meta?.summarized_by || 'Hub AI');
    sHost.innerHTML = '<div class="summary-meta">' + esc(by) + ' ' + source + '</div>';
    sHost.append(renderSummaryMarkdown(summary.markdown));
  } else {
    const text = native
      ? (d.naverSummaryPending ? '네이버에서 요약 중입니다. 잠시 뒤 다시 확인하세요.' : '네이버 요약을 만들면 클로바노트 계정에도 저장됩니다.')
      : 'Hub AI 요약을 누르면 전사에서 주요 내용과 할 일을 정리합니다.';
    sHost.innerHTML = '<div class="empty-state"><p class="empty-sub">' + esc(text) + '</p>' + source + '</div>';
  }
}

function renderSummaryButton() {
  const button = $('#btnSummarize');
  const d = state.detail;
  if (!d) return;
  const provider = $('#summaryProvider');
  provider.hidden = !state.status?.naverSummaryAvailable || !d.naverNote;
  provider.value = state.summaryProvider;
  $('#sumCliSelect').hidden = state.summaryProvider === 'naver';
  if (button.hasAttribute('aria-busy')) return;
  if (state.summaryProvider === 'naver') {
    button.disabled = !state.status?.hasSession;
    button.textContent = d.naverSummaryPending ? '다시 확인' : (d.naverSummary ? '새로고침' : '네이버 요약 만들기');
    setButtonHelp(button, '네이버 계정에 요약을 저장하고 Vault로 가져옵니다.\n이미 저장된 요약은 그대로 가져옵니다.');
  } else {
    button.disabled = Boolean(d.summarizing);
    button.textContent = button.disabled ? 'Hub AI 요약 중…' : (d.summary ? 'Hub AI 요약 재생성' : 'Hub AI 요약');
    setButtonHelp(button, '선택한 Hub AI로 요약을 만듭니다.\n결과는 Vault에 저장됩니다.');
  }
}

function applyTab() {
  setActiveOption('.tab[data-tab]', (button) => button.dataset.tab === state.activeTab);
  $('#tabTranscript').hidden = state.activeTab !== 'transcript';
  $('#tabSummary').hidden = state.activeTab !== 'summary';
  $('#tabMarkdown').hidden = state.activeTab !== 'markdown';
  $('#btnDownloadSummary').hidden = !activeSummary()?.markdown;
}

async function loadStatus() {
  state.status = await api('/api/status');
  renderStatus();
}

async function loadNotes(preferredFile = '') {
  const request = ++listRequest;
  const query = state.query;
  const qs = new URLSearchParams({ includeHidden: '1', q: query });
  const r = await api(`/api/notes?${qs}`);
  if (request !== listRequest || query !== state.query) return;
  state.notes = r.notes || [];
  renderNoteList();
  const first = $('.note-row[data-file]');
  if (!state.selectedFile && first && !state.selecting) {
    const preferred = visibleNotes().find(note => note.filename === preferredFile);
    if (await openNote(preferred?.filename || first.dataset.file) && preferred && mobileLayout.matches) {
      $('.workspace').classList.add('show-detail');
    }
  }
}

function clearSelectedNote() {
  noteRequest += 1;
  state.selectedFile = '';
  state.detail = null;
  $('#detailAudio').pause();
  $('.workspace').classList.remove('show-detail');
  renderDetail();
}

async function refreshNotes({ status = false, detail = true } = {}) {
  const selectedFile = state.selectedFile;
  await Promise.all([loadNotes(), status ? loadStatus() : null]);
  if (detail && selectedFile && selectedFile === state.selectedFile) await openNote(selectedFile);
}

async function openNote(filename) {
  const request = ++noteRequest;
  const differentNote = state.detail?.filename !== filename;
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
    if (!differentNote) {
      detail.naverSummaryPending = state.detail?.naverSummaryPending && !detail.naverSummary;
      detail.naverSummaryUrl = state.detail?.naverSummaryUrl;
    }
    state.detail = detail;
    if (differentNote) state.summaryProvider = state.status?.naverSummaryAvailable && detail.naverNote ? 'naver' : 'hub';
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

function showVaultFolder() {
  $('#vaultFolderPath').value = state.status?.vaultOut || '';
  $('#vaultFolderModal').showModal();
}

async function openVaultOnPc(trash = false) {
  await api('/api/open-vault', { method: 'POST', body: { trash } });
  showToast(trash ? 'Windows PC에서 Vault 휴지통을 열었습니다' : 'Windows PC에서 Vault 폴더를 열었습니다');
}

$('#btnVaultOpen').onclick = async () => {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) return showVaultFolder();
  try {
    await openVaultOnPc();
  } catch (err) {
    showVaultFolder();
    showToast(err.message, 4000, true);
  }
};
for (const [id, trash] of [['#btnOpenVaultPc', false], ['#btnOpenVaultTrash', true]]) {
  $(id).onclick = () => openVaultOnPc(trash).catch(err => showToast(err.message, 4000, true));
}
$('#btnCopyVaultFolder').onclick = async () => {
  const field = $('#vaultFolderPath');
  try {
    await navigator.clipboard.writeText(field.value);
    showToast('Vault 경로를 복사했습니다');
  } catch {
    field.focus();
    field.select();
    showToast('선택된 Vault 경로를 복사하세요');
  }
};

$('#btnTrashSelected').onclick = () => {
  if (!state.checkedNotes.size) return;
  const dialog = $('#vaultTrashModal');
  $('#vaultTrashName').textContent = state.checkedNotes.size + '개 Vault 노트';
  dialog.showModal();
};
$('#btnConfirmVaultTrash').onclick = (event) => withButtonBusy(event.currentTarget, '이동 중…', () => manageSelectedNotes('trash'));

async function requestNoteChanges(action, files) {
  if (state.status?.bulkNoteActionsAvailable) {
    const result = await api('/api/notes/manage', {
      method: 'POST', body: { action, files, confirm: action === 'trash' },
    });
    return result.results;
  }
  const results = [];
  for (const filename of files) {
    const trash = action === 'trash';
    const body = trash ? { file: filename, confirm: true } : { file: filename, hiddenFromList: action === 'hide' };
    try {
      await api(trash ? '/api/note/trash' : '/api/note/meta', { method: 'POST', body });
      results.push({ filename, ok: true });
    } catch (err) {
      results.push({ filename, ok: false, error: err.message });
    }
  }
  return results;
}

async function manageSelectedNotes(action) {
  if (state.managingNotes || !state.checkedNotes.size) return;
  state.managingNotes = true;
  renderSelection();
  try {
    const results = await requestNoteChanges(action, [...state.checkedNotes]);
    const done = new Set(results.filter(item => item.ok).map(item => item.filename));
    const failures = results.filter(item => !item.ok);
    if (action === 'trash') $('#vaultTrashModal').close();
    for (const file of done) state.checkedNotes.delete(file);
    if (done.has(state.selectedFile)) clearSelectedNote();
    state.notes = state.notes.filter(note => !done.has(note.filename));
    renderNoteList();
    const label = { hide: '숨김', restore: '복원', trash: '휴지통으로 이동' }[action];
    const message = [done.size + '개 ' + label, failures.length ? failures.length + '개 실패 · ' + failures[0].error : ''];
    showToast(message.filter(Boolean).join('\n'), 5000, Boolean(failures.length));
    await refreshNotes({ status: true, detail: false });
  } catch (err) {
    showToast(err.message, 4000, true);
  } finally {
    state.managingNotes = false;
    renderSelection();
    if (!$('#vaultTrashModal').open) $('#btnSelectNotes').focus();
  }
}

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
  $('#hubModeSelect').value = activeSummary() ? 'summary' : 'transcript';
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
          summaryProvider: state.summaryProvider,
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
  if (state.selecting) {
    state.checkedNotes.clear();
    renderNoteList();
  }
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { void loadNotes(); }, 180);
};

document.querySelectorAll('.seg-btn[data-filter]').forEach((b) => {
  b.onclick = () => {
    if (state.managingNotes) return;
    const viewingHidden = b.dataset.filter === 'hidden';
    if (state.detail && Boolean(state.detail.hiddenFromList) !== viewingHidden) clearSelectedNote();
    state.filter = b.dataset.filter;
    state.checkedNotes.clear();
    setActiveOption('.seg-btn[data-filter]', (button) => button === b);
    renderNoteList();
  };
});

$('#btnSelectNotes').onclick = () => {
  state.selecting = !state.selecting;
  state.checkedNotes.clear();
  renderNoteList();
};
$('#selectVisibleNotes').onchange = (event) => {
  state.checkedNotes = new Set(event.target.checked ? visibleNotes().map(note => note.filename) : []);
  for (const checkbox of document.querySelectorAll('.note-check')) checkbox.checked = event.target.checked;
  renderSelection();
};
$('#btnHideSelected').onclick = () => manageSelectedNotes(state.filter === 'hidden' ? 'restore' : 'hide');
$('#noteList').onchange = (event) => {
  const check = event.target.closest('.note-check');
  if (!check || state.managingNotes) return;
  if (check.checked) state.checkedNotes.add(check.dataset.check);
  else state.checkedNotes.delete(check.dataset.check);
  renderSelection();
};

$('#noteList').onclick = async (e) => {
  const row = e.target.closest('.note-row[data-file]');
  if (!row || state.managingNotes) return;
  if (state.selecting) {
    $('.note-check', row.parentElement)?.click();
    return;
  }
  if (!(await openNote(row.dataset.file))) return;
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

function downloadMarkdown(summaryTab) {
  const note = state.detail;
  if (!note) return;
  const markdown = summaryTab ? activeSummary()?.markdown : note.markdown;
  if (!markdown) return;
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  const suffix = state.summaryProvider === 'naver' ? '.naver.summary.md' : '.summary.md';
  link.download = summaryTab ? note.filename.replace(/\.md$/i, suffix) : note.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#btnDownloadMd').onclick = () => downloadMarkdown(false);
$('#btnDownloadSummary').onclick = () => downloadMarkdown(true);

$('#summaryProvider').onchange = (event) => {
  if (!state.detail) return;
  state.summaryProvider = event.target.value;
  state.activeTab = 'summary';
  renderSummaryButton();
  renderSummaryPanel();
  applyTab();
};

$('#btnSummarize').onclick = async () => {
  const file = state.detail?.filename;
  if (!file) return;
  const native = state.summaryProvider === 'naver';
  try {
    await withButtonBusy($('#btnSummarize'), native ? '네이버 요약 확인 중…' : 'Hub AI 요약 중…', async () => {
      if (native) {
        const result = await api('/api/note/naver-summary', {
          method: 'POST',
          body: { file, generate: !state.detail.naverSummary && !state.detail.naverSummaryPending },
        });
        if (state.selectedFile === file && state.detail?.filename === file) {
          if (result.summary) state.detail.naverSummary = result.summary;
          state.detail.naverSummaryUrl = result.url;
          state.detail.naverSummaryPending = result.phase === 'pending';
          state.activeTab = 'summary';
          renderSummaryPanel();
          applyTab();
        }
        showToast(result.summary ? '네이버 요약을 Vault로 가져왔습니다' : (result.phase === 'pending' ? '네이버에서 요약 중입니다' : '네이버에 저장된 요약이 없습니다'));
        if (result.summary) await refreshNotes({ status: true, detail: false });
        return;
      }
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

const cloudLabels = {
  receiving: 'Hub로 전송 중',
  queued: '전사 대기',
  uploading: '네이버 업로드 중',
  transcribing: '네이버 전사 중',
  importing: 'Vault 저장 중',
  done: 'Vault 저장 완료',
  failed: '처리 실패',
};
const cloudDropZone = $('#cloudDropZone');
const cloudFileInput = $('#cloudAudioFile');
const cloudUploadJobs = $('#cloudUploadJobs');
let cloudJobs = [];
let cloudTimer = null;
let cloudSending = false;
let cloudMessage = '';
let cloudTransfer = null;
let cloudPollRequest = 0;

const cloudActive = job => ['receiving', 'queued', 'uploading', 'transcribing', 'importing'].includes(job.phase);
const cloudLocked = () => cloudSending || (!state.status?.cloudBatchAvailable && cloudJobs.some(cloudActive));
const isFileDrag = event => Array.from(event.dataTransfer?.types || []).includes('Files');

function cloudJobLabel(job) {
  return [job.name, cloudLabels[job.phase], Number.isFinite(job.progress) ? job.progress + '%' : '', job.error]
    .filter(Boolean).join(' · ');
}

function renderCloudJobs() {
  const unlocked = !cloudLocked();
  const ready = state.status?.cloudUploadAvailable && state.status?.hasSession;
  cloudFileInput.multiple = Boolean(state.status?.cloudBatchAvailable);
  cloudFileInput.disabled = !unlocked || !state.status?.cloudUploadAvailable;
  $('#btnCloudUploadSubmit').disabled = !unlocked || !ready;
  const active = cloudTransfer || cloudJobs.find(job => cloudActive(job) && job.phase !== 'queued');
  const bar = $('#cloudUploadProgress');
  bar.hidden = !active;
  if (Number.isFinite(active?.progress)) bar.value = active.progress;
  else bar.removeAttribute('value');
  $('#cloudUploadStatus').textContent = cloudTransfer ? cloudJobLabel(cloudTransfer) : cloudMessage ||
    (!state.status ? '서버 연결 확인 중…' : !ready ? '로그인 · 설정에서 네이버 계정을 연결하세요.' : '');
  const queued = cloudJobs.filter(cloudActive).length;
  $('#btnCloudUpload').textContent = queued ? '오디오 처리 중 (' + queued + ')' : '오디오 업로드';

  const rows = cloudJobs.map(job => {
    const id = esc(job.id || 'latest');
    const action = job.phase === 'done' && job.filename
      ? ' data-cloud-open="' + id + '">노트 열기'
      : job.phase === 'failed' && job.noteId
        ? ' data-cloud-retry="' + id + '">다시 확인'
        : '';
    return '<li><span>' + esc(cloudJobLabel(job)) + '</span>' +
      (action ? '<button type="button" class="btn sm"' + action + '</button>' : '') + '</li>';
  }).join('');
  cloudUploadJobs.hidden = !rows;
  if (cloudUploadJobs.dataset.rows !== rows) {
    const focus = document.activeElement?.dataset;
    cloudUploadJobs.innerHTML = rows;
    cloudUploadJobs.dataset.rows = rows;
    if (focus?.cloudOpen || focus?.cloudRetry) {
      Array.from(cloudUploadJobs.querySelectorAll('button')).find(button =>
        (focus.cloudOpen && button.dataset.cloudOpen === focus.cloudOpen) ||
        (focus.cloudRetry && button.dataset.cloudRetry === focus.cloudRetry))?.focus({ preventScroll: true });
    }
  }
}

async function checkCloudJob() {
  clearTimeout(cloudTimer);
  if (!state.status) return;
  const request = ++cloudPollRequest;
  if (!state.status?.cloudUploadAvailable) {
    cloudMessage = '오디오 업로드를 사용하려면 Clova Note Vault 서버를 최신 버전으로 시작하세요.';
    renderCloudJobs();
    return;
  }
  try {
    const r = await api('/api/cloud-upload');
    if (request !== cloudPollRequest) return;
    const previous = new Set(cloudJobs.filter(job => job.phase === 'done').map(job => job.filename));
    cloudJobs = (r.jobs || (r.job ? [r.job] : [])).slice().reverse();
    if (cloudJobs.some(job => job.phase === 'done' && !previous.has(job.filename))) {
      void refreshNotes({ status: true }).catch(() => {});
    }
    renderCloudJobs();
  } catch (err) {
    if (!cloudSending && request === cloudPollRequest) $('#cloudUploadStatus').textContent = err.message;
  } finally {
    if (request === cloudPollRequest && (cloudSending || cloudJobs.some(cloudActive))) cloudTimer = setTimeout(checkCloudJob, 2500);
  }
}

function transferAudio(file) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const qs = new URLSearchParams({ filename: file.name });
    if (state.status?.cloudBatchAvailable) qs.set('queue', '1');
    request.open('POST', '/api/cloud-upload?' + qs);
    request.setRequestHeader('x-clova-upload', '1');
    request.responseType = 'json';
    request.upload.onprogress = e => {
      const progress = e.lengthComputable ? Math.round(100 * e.loaded / e.total) : null;
      cloudTransfer = { name: file.name, phase: 'receiving', progress };
      renderCloudJobs();
    };
    request.onload = () => {
      const result = request.response;
      if (request.status === 202 && result?.ok) resolve(result.job);
      else reject(new Error(result?.error || '전송 실패 (HTTP ' + request.status + ')'));
    };
    request.onerror = () => reject(new Error('연결이 끊겼습니다. 다시 전송하기 전에 처리 목록을 확인하세요.'));
    request.send(file);
  });
}

$('#btnCloudUpload').onclick = () => {
  $('#cloudUploadModal').showModal();
  renderCloudJobs();
  if (!cloudSending) void checkCloudJob();
};

for (const name of ['dragover', 'drop']) {
  $('#cloudUploadModal').addEventListener(name, event => {
    if (isFileDrag(event)) event.preventDefault();
  });
}
cloudDropZone.addEventListener('dragover', event => {
  if (!isFileDrag(event)) return;
  const allowed = !cloudFileInput.disabled;
  event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
  cloudDropZone.classList.toggle('is-dragging', allowed);
});
cloudDropZone.addEventListener('dragleave', event => {
  if (!cloudDropZone.contains(event.relatedTarget)) cloudDropZone.classList.remove('is-dragging');
});
cloudDropZone.addEventListener('drop', event => {
  if (!isFileDrag(event)) return;
  cloudDropZone.classList.remove('is-dragging');
  if (cloudFileInput.disabled) return;
  const files = event.dataTransfer.files;
  if (!files.length) return;
  if (!cloudFileInput.multiple && files.length > 1) {
    cloudMessage = '이 서버 버전에서는 파일 하나를 선택하세요.';
  } else {
    cloudFileInput.files = files;
    cloudFileInput.dispatchEvent(new Event('change'));
  }
  renderCloudJobs();
});
cloudFileInput.addEventListener('change', () => {
  cloudFileInput.removeAttribute('aria-invalid');
  const count = cloudFileInput.files.length;
  cloudMessage = count ? '선택한 파일 ' + count + '개' : '';
  renderCloudJobs();
});

$('#cloudUploadForm').onsubmit = async event => {
  event.preventDefault();
  if (cloudLocked()) return;
  const files = Array.from(cloudFileInput.files);
  if (!files.length) return;
  if (files.length > 10) {
    cloudMessage = '한 번에 최대 10개 파일을 선택하세요.';
    cloudFileInput.setAttribute('aria-invalid', 'true');
    cloudFileInput.focus();
    renderCloudJobs();
    return;
  }
  cloudSending = true;
  void checkCloudJob();
  const errors = [];
  let accepted = 0;
  try {
    for (const file of files) {
      if (!file.size || file.size > 300 * 1024 * 1024 || !/\.(m4a|mp3|aac|amr|wav)$/i.test(file.name)) {
        errors.push(file.name + ' · 지원 형식의 300MB 이하 오디오를 선택하세요.');
        continue;
      }
      cloudTransfer = { name: file.name, phase: 'receiving' };
      renderCloudJobs();
      try {
        const job = await transferAudio(file);
        cloudJobs = [job, ...cloudJobs.filter(item => job.id && item.id !== job.id)];
        accepted += 1;
      } catch (err) { errors.push(file.name + ' · ' + err.message); }
    }
    if (accepted) cloudFileInput.value = '';
    cloudMessage = [accepted ? accepted + '개 접수 완료' : '', ...errors].filter(Boolean).join('\n');
  } finally {
    cloudSending = false;
    cloudTransfer = null;
    renderCloudJobs();
    void checkCloudJob();
  }
};

cloudUploadJobs.addEventListener('click', async event => {
  const action = event.target.closest('button');
  const id = action?.dataset.cloudOpen || action?.dataset.cloudRetry;
  if (!id) return;
  const job = cloudJobs.find(item => (item.id || 'latest') === id);
  if (!job) return;
  if (action.dataset.cloudRetry) {
    try {
      await withButtonBusy(action, '확인 중…', async () => {
        const qs = id === 'latest' ? '' : '?' + new URLSearchParams({ queue: '1', id });
        const res = await fetch('/api/cloud-upload/retry' + qs, { method: 'POST', headers: { 'x-clova-upload': '1' } });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '전사 상태를 확인하지 못했습니다.');
        await checkCloudJob();
      });
    } catch (err) {
      cloudMessage = err.message;
      renderCloudJobs();
    }
  } else if (job.filename && await openNote(job.filename)) {
    $('#cloudUploadModal').close();
    $('.workspace').classList.add('show-detail');
    if (mobileLayout.matches) {
      $('.detail-pane').scrollTop = 0;
      $('#btnBackToNotes').focus({ preventScroll: true });
    }
  }
});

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
    await loadNotes(new URLSearchParams(location.search).get('note') || '');
    if (state.status?.cloudUploadAvailable) void checkCloudJob();
  } catch (err) {
    showToast(err.message || '초기화 실패', 5000, true);
  }
})();
