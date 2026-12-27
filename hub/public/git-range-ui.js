'use strict';

const diffAnnotationQueues = new Map();
let diffAnnotationSeq = 0;

function formatDiffBatch(items) {
  const header = `[Diff 인라인 코멘트 ${items.length}건 — 아래 항목을 순서대로 검토·반영해 주세요]`;
  const blocks = items.map((item, idx) => [
    `${idx + 1}) ${item.where}`,
    ...(item.lines.length ? ['```diff', ...item.lines, '```'] : []),
    item.value,
  ].join('\n'));
  return [header, '', ...blocks].join('\n\n');
}

function mountDiffComments(pre, { lines, file, staged, version, untracked, scope, render, readOnly=false, noteKey='', target=null }) {
  if (!diffAnnotationQueues.has(noteKey)) diffAnnotationQueues.set(noteKey, []);
  const diffAnnotationQueue=diffAnnotationQueues.get(noteKey);
  const bar = pre.nextElementSibling;
  let old = 0, next = untracked ? 1 : 0, anchor = -1;
  const rows = [...pre.children];
  const host = bar?.parentElement;
  let batchEl = host?.querySelector('[data-gr-batch]');
  if (!batchEl && bar) {
    batchEl = document.createElement('div');
    batchEl.className = 'pg-diff-batch';
    batchEl.dataset.grBatch = '1';
    batchEl.hidden = true;
    bar.after(batchEl);
  }
  const paintNoteMarkers = () => {
    const noted = new Set();
    for (const item of diffAnnotationQueue) {
      if (item.file !== file) continue;
      for (let i = item.start; i <= item.end; i++) noted.add(i);
    }
    rows.forEach((row, i) => row.classList.toggle('has-note', noted.has(i)));
  };
  const renderBatch = () => {
    paintNoteMarkers();
    if (!batchEl) return;
    if (!diffAnnotationQueue.length) {
      batchEl.hidden = true;
      batchEl.replaceChildren();
      return;
    }
    batchEl.hidden = false;
    batchEl.innerHTML = `<div class="pg-diff-batch-hd">
        <span class="row" style="gap:6px"><span class="badge warn" style="font-variant-numeric:tabular-nums">모아둔 코멘트 ${diffAnnotationQueue.length}건</span><span class="ums">여러 파일·줄의 메모를 한 번에 보낼 수 있습니다.</span></span>
        <span class="row" style="gap:6px">
          <button type="button" class="ghost btn-sm" data-gr-batch-clear>비우기</button>
          <button type="button" class="primary btn-sm" data-gr-batch-send>일괄 채팅에 넣기 (${diffAnnotationQueue.length})</button>
        </span>
      </div>
      <div class="pg-diff-batch-list">${diffAnnotationQueue.map((item) => `
        <div class="pg-diff-batch-item">
          <code class="pg-diff-batch-loc" title="${esc(item.where)}">${esc(item.where)}</code>
          <span class="pg-diff-batch-note" title="${esc(item.value)}">${esc(item.value)}</span>
          <button type="button" class="ghost icon-btn btn-sm" data-gr-batch-rm="${item.id}" aria-label="코멘트 삭제" title="삭제">${window.UI_ICO.close}</button>
        </div>`).join('')}</div>`;
    $('[data-gr-batch-clear]', batchEl).onclick = () => {
      diffAnnotationQueue.length = 0;
      renderBatch();
      toast('모아둔 코멘트를 비웠습니다.');
    };
    $('[data-gr-batch-send]', batchEl).onclick = () => {
      const snapshot = diffAnnotationQueue.splice(0, diffAnnotationQueue.length);
      renderBatch();
      deliverDiffComment('', [], formatDiffBatch(snapshot), target);
    };
    batchEl.querySelectorAll('[data-gr-batch-rm]').forEach((btn) => {
      btn.onclick = () => {
        const id = Number(btn.dataset.grBatchRm);
        const idx = diffAnnotationQueue.findIndex((x) => x.id === id);
        if (idx >= 0) diffAnnotationQueue.splice(idx, 1);
        renderBatch();
      };
    });
  };
  const refs = lines.map((line, i) => {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (h) { old = +h[1]; next = +h[2]; return; }
    if ((!old && !next) || !/^[+ -]/.test(line)) return;
    const ref = line[0] === '-' ? '-' + old : '+' + next;
    if (line[0] !== '+') old++;
    if (line[0] !== '-') next++;
    const row = rows[i];
    row.tabIndex = 0;
    row.title = '줄 선택 · Shift로 범위 선택';
    row.setAttribute('role','button');
    row.dataset.line = ref;
    row.onclick = e => choose(i, e.shiftKey);
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i,e.shiftKey); }
    };
    return ref;
  });
  renderBatch();
  function choose(index, extend) {
    if (!extend || anchor < 0) anchor = index;
    const start = Math.min(anchor,index), end = Math.max(anchor,index);
    rows.forEach((row,i) => row.classList.toggle('selected-change', i >= start && i <= end));
    const where = file + ':' + refs[start] + (end > start ? ' ~ ' + refs[end] : '');
    const actions = !readOnly && version && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      ? staged ? [['unstage','선택 해제']] : [['stage','선택 스테이지'],['revert','선택 되돌리기']] : [];
    bar.hidden = false;
    bar.innerHTML = '<code>' + esc(where) + '</code><form class="review-controls"><input aria-label="줄 코멘트" placeholder="수정 지시 또는 질문" required><button class="btn-sm primary">채팅에 넣기</button><button type="button" class="btn-sm" data-gr-queue title="여러 줄의 메모를 모아 한 번에 전송">메모 담기</button></form><div class="review-controls"></div>';
    $('form',bar).onsubmit = e => {
      e.preventDefault();
      const value = $('input',bar).value.trim();
      if (value) deliverDiffComment(where, lines.slice(start,end+1), value, target);
    };
    $('[data-gr-queue]', bar).onclick = () => {
      const inp = $('input', bar);
      const value = inp.value.trim();
      if (!value) { inp.focus(); toast('담을 코멘트 내용을 입력하세요.'); return; }
      diffAnnotationQueue.push({ id: ++diffAnnotationSeq, file, where, start, end, lines: lines.slice(start, end + 1), value });
      inp.value = '';
      renderBatch();
      toast(`코멘트를 담았습니다 (${diffAnnotationQueue.length}건)`);
    };
    for (const [action,label] of actions) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn-sm'; b.textContent = label;
      b.onclick = async () => {
        const shared=pre.closest('.pg-wrap')?.querySelector('[data-gr-share]');
        if (shared && !shared.checked) return toast('공유 작업 폴더를 먼저 확인하세요.');
        if (action === 'revert' && !await confirmHubMessage(where + ' 선택 범위를 백업한 뒤 되돌릴까요?')) return;
        b.disabled = true;
        try {
          await api('/api/git/range', { method:'POST', requireOk:true, body:{ ...scope, sharedConfirmed:!!pre.closest('.pg-wrap')?.querySelector('[data-gr-share]')?.checked, file, version, start, end, action } });
          await render();
        } catch (err) { toast(err.message, 5000, 'danger'); b.disabled = false; }
      };
      bar.lastChild.append(b);
    }
  }
}

function deliverDiffComment(where, lines, value, targetSession) {
  const text = lines.length ? [where, '```diff', ...lines, '```', value].join('\n') : value;
  if (stageReviewInChat(text, '', targetSession, {navigate:!!targetSession})) { toast('채팅 초안에 추가했습니다.'); return; }
  const terms = state.terms.filter(t => t.exited === null && ['codex','claude','agy'].includes(t.agent));
  const drawer = openDrawer({ title:'검토할 세션', focus:true, bodyHTML:'<div data-diff-target></div>' });
  const target = $('[data-diff-target]',drawer);
  if (!terms.length) target.textContent = '실행 중인 CLI 세션이 없습니다.';
  for (const t of terms) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-sm'; b.textContent = t.agent + ' · ' + t.title + ' · t:' + t.id;
    b.onclick = () => { drawer.close(); stageReviewInChat(text, '', { kind:'term', id:t.id }, { navigate:true }); };
    target.append(b);
  }
}
