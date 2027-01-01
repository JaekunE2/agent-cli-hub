function scheduleRunBadge(run) {
  if (!run) return '—';
  const labels = {
    queued: '대기 중', starting: '시작 중', running: '실행 중', succeeded: '실행 완료',
    failed: '실패', skipped: '건너뜀', cancelled: '취소됨', interrupted: '중단됨',
  };
  const status = run.reason === 'HELD' ? '일시 보류됨'
    : run.reason === 'MISFIRE_SKIPPED' ? '누락된 예약 건너뜀'
    : run.reason === 'OVERLAP' ? '진행 중인 작업과 겹쳐 건너뜀'
    : run.reason === 'PROJECT_PAUSED' ? '프로젝트 재개 대기'
    : run.reason === 'WORKER_UNCERTAIN' ? '실행 확인 필요'
    : run.recheckAt ? '사용 중 · 자동 재확인'
    : labels[run.status] || run.status;
  const tone = { succeeded: 'ok', failed: 'danger', interrupted: 'danger', running: 'ok' }[run.status] || 'warn';
  return `<span class="schedule-badge ${tone}">${esc(status)}</span>`;
}

function scheduleRunMatchesFilter(run, filter) {
  if (filter === 'all') return true;
  if (filter === 'succeeded') return run.status === 'succeeded';
  if (filter === 'failed') return ['failed', 'interrupted'].includes(run.status) || run.verificationStatus === 'fail';
  if (filter === 'skipped') return run.status === 'skipped' || run.status === 'cancelled' || run.reason === 'HELD';
  return true;
}

function openScheduleHistory(item, onClose, schedules = []) {
  let generation = 0;
  let pages = 1, fallback;
  let retrying;
  let runFilter = 'all';
  let loadedRows = [];
  const requestIds = new Map();
  const drawer = openDrawer({
    title: '실행 이력',
    focus: true,
    onClose: () => { generation++; clearTimeout(fallback); onClose?.(); },
    bodyHTML: `<h3>${esc(item.name)}</h3><p role="status" data-run-error></p>
      <details data-sch-changes hidden><summary>보류 및 재개 이력</summary><ol></ol></details>
      <div class="seg sch-run-filters" role="group" aria-label="실행 이력 필터" data-run-filters hidden></div>
      <ol class="schedule-runs" aria-label="실행 이력" aria-live="polite"></ol><p data-run-empty hidden>아직 실행 이력이 없습니다.</p>
      <button type="button" data-run-more hidden>이전 실행 더 보기</button>`,
  });
  const error = $('[data-run-error]', drawer);
  const filterBar = $('[data-run-filters]', drawer);
  const emptyEl = $('[data-run-empty]', drawer);
  const contents = new WeakMap();
  const more = $('[data-run-more]', drawer);
  function renderRows() {
    const uniqueRows = [...new Map(loadedRows.map(row => [row.id, row])).values()];
    filterBar.hidden = !uniqueRows.length;
    if (uniqueRows.length) {
      const chip = (id, label) => {
        const count = uniqueRows.filter(r => scheduleRunMatchesFilter(r, id)).length;
        return `<button type="button" data-run-filt="${id}" aria-pressed="${runFilter === id}" class="${runFilter === id ? 'on' : ''}">${label} <span class="seg-cnt">${count}</span></button>`;
      };
      const html = chip('all', '전체') + chip('succeeded', '성공') + chip('failed', '실패') + chip('skipped', '건너뜀');
      if (filterBar._html !== html) { filterBar.innerHTML = html; filterBar._html = html; }
    }
    const visible = uniqueRows.filter(row => scheduleRunMatchesFilter(row, runFilter));
    emptyEl.hidden = visible.length > 0;
    emptyEl.textContent = uniqueRows.length ? '선택한 조건에 해당하는 실행 이력이 없습니다.' : '아직 실행 이력이 없습니다.';
    const list = $('.schedule-runs', drawer);
    const existing = new Map([...list.children].map(el => [el.dataset.runId, el]));
    const template = document.createElement('template');
    let at = list.firstElementChild;
    for (const run of visible) {
      const html = scheduleRunRow(run, schedules, retrying === run.id);
      let node = existing.get(run.id);
      existing.delete(run.id);
      if (!node || contents.get(node) !== html) {
        const wasOpen = new Set([...(node?.querySelectorAll('details[open] summary') || [])].map(s => s.textContent));
        template.innerHTML = html;
        const next = template.content.firstElementChild;
        contents.set(next, html);
        if (wasOpen.size) next.querySelectorAll('details').forEach(el => {
          if (wasOpen.has(el.querySelector('summary').textContent)) el.open = true;
        });
        if (at === node) at = next;
        node?.replaceWith(next);
        node = next;
      }
      if (at !== node) list.insertBefore(node, at);
      at = node.nextElementSibling;
    }
    existing.forEach(el => el.remove());
  }
  filterBar.addEventListener('click', event => {
    const btn = event.target.closest('[data-run-filt]');
    if (!btn) return;
    runFilter = btn.dataset.runFilt;
    renderRows();
    filterBar.querySelector(`[data-run-filt="${CSS.escape(runFilter)}"]`)?.focus({ preventScroll: true });
  });
  async function load() {
    clearTimeout(fallback);
    const current = ++generation;
    const rows = [];
    let cursor;
    let seq;
    more.disabled = true;
    try {
      for (let i = 0; i < pages; i++) {
        const query = new URLSearchParams({ limit: 50 });
        if (cursor) query.set('before', cursor);
        const page = await scheduleRequest(schedulePath(item.id) + '/runs?' + query);
        if (!drawer.isConnected || generation !== current) return;
        if (i === 0) {
          const actions = page.stateHistory || [];
          const details = $('[data-sch-changes]', drawer);
          const labels = {hold:'일시 보류', release:'보류 해제', pause:'일시정지', resume:'예약 재개'};
          const html = actions.map(({at,action}) => `<li><time>${esc(scheduleDate(at))}</time> · ${esc(labels[action])}</li>`).join('');
          details.hidden = !actions.length;
          if (details._html !== html) { $('ol',details).innerHTML = html; details._html = html; }
          if (page.confirmation) rows.push(page.confirmation);
        }
        seq ??= page.seq;
        rows.push(...page.items);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      error.textContent = '';
      loadedRows = rows;
      renderRows();
      more.hidden = !cursor;
      if (rows.some(row => row.reason === 'WORKER_UNCERTAIN' || ['queued', 'starting', 'running'].includes(row.status))) {
        fallback = setTimeout(() => { if (drawer.isConnected) void load(); }, 2500);
      }
      return seq;
    } catch (cause) {
      if (generation === current) error.textContent = cause.message;
    } finally {
      if (generation === current) more.disabled = false;
    }
  }
  $('.schedule-runs',drawer).addEventListener('click',async event=>{
    const retry = event.target.closest('[data-retry-step]');
    if (retry) {
      if (retrying || retry.disabled || !await confirmHubMessage('현재 입력 자료로 이 단계만 다시 실행할까요? 외부 전송이 이미 처리됐는지 먼저 확인하세요. 후속 스케줄은 실행하지 않습니다.')) return;
      if (retrying || retry.disabled) return;
      const retryRunId = retry.dataset.retryStep;
      retrying = retryRunId;
      retry.disabled = true;
      retry.textContent = '요청 중…';
      try {
        if (!requestIds.has(retryRunId)) requestIds.set(retryRunId, crypto.randomUUID());
        await scheduleRequest(schedulePath(item.id) + '/run', { method:'POST', body:{
          revision:item.revision, requestId:requestIds.get(retryRunId), retryRunId,
        } });
        if (drawer.isConnected) await load();
      } catch (cause) {
        error.textContent = cause.message;
        const button = $('[data-retry-step]', drawer);
        if (button?.dataset.retryStep === retryRunId) {
          button.disabled = false;
          button.textContent = '이 단계만 다시 실행';
        }
      } finally { retrying = null; }
      return;
    }
    const button=event.target.closest('[data-confirm-ended]');
    if(!button || button.disabled || !await confirmHubMessage('실행이 끝난 것을 직접 확인했나요? 종료 확인만 기록하며 작업을 중단하거나 재전송하지 않습니다. 대기 작업은 자동으로 시작되지 않습니다. 해당 스케줄에서 ‘보류’를 누르면 그 스케줄의 대기 작업이 모두 취소됩니다.'))return;
    if(button.disabled)return;
    button.disabled=true;
    try{
      await scheduleRequest(schedulePath(item.id)+'/confirm-ended',{method:'POST',body:{
        revision:item.revision,runId:button.dataset.confirmEnded
      }});
      await load();
    }catch(cause){error.textContent=cause.message;button.disabled=false;}
  });
  more.onclick = () => { pages++; void load(); };
  return { close: drawer.close, load };
}

function scheduleArchiveNote(run) {
  if (!run.appOutputStatus) return '';
  const until = run.appOutputExpiresAt;
  const label = {
    archived: '스케줄 보관본 · ' + (until ? new Date(until).toLocaleString(document.documentElement.lang) : '') + '까지',
    expired: '보관 기간 만료',
    evicted: '보관본 삭제됨',
    unavailable: '실행 결과를 열 수 없습니다.',
    live: run.appOutputSkipped === 'oversize' ? '파일 크기 초과 · 원본만 열 수 있습니다.'
      : run.appOutputSkipped === 'failed' ? '보관 실패 · 원본만 열 수 있습니다.' : '원본만 열 수 있습니다.',
  }[run.appOutputStatus];
  return label ? '<p class="structured-tool-detail">' + esc(label) + '</p>' : '';
}

function scheduleRunRow(run, schedules = [], retrying) {
  const failure = scheduleFailureLabel(run);
  const reason = failure && (run.errorSummary || failure);
  const stage = run.targetSnapshot?.actionLabel || run.targetSnapshot?.sessionLabel || '';
  const issue = reason ? `<p class="sch-issue">${stage ? esc(stage)+' · ' : ''}${esc(String(reason).split('\n')[0].slice(0,220))}</p>` : '';
  const summary = [run.outputSummary, run.errorSummary || run.failureHint].filter(text=>text && (!reason || text!==reason || text.length>220 || text.includes('\n')))
    .map(text => `<pre>${esc(text)}</pre>`).join('');
  const termId = run.targetSnapshot?.termId ? String(run.targetSnapshot.termId) : '';
  const liveTerm = termId && (state.terms || []).find(t => String(t.id) === termId && t.exited === null);
  const termLink = liveTerm
    ? `<a href="#term:${encodeURIComponent(termId)}" data-schedule-term="${esc(termId)}">세션 보기</a>` : '';
  const sessionLink = run.sessionId
    ? `<a href="#recent:${encodeURIComponent(run.sessionId)}:chat" data-schedule-session="${esc(run.sessionId)}" data-schedule-cli="${esc(run.targetSnapshot?.cli || '')}">대화 열기</a>` : '';
  const verify = run.targetSnapshot?.appId && run.verificationStatus
    ? `<button type="button" class="ghost btn-sm" data-schedule-app-check="${esc(run.targetSnapshot.appId)}" data-app-run="${esc(run.id)}">앱 검증 기록</button>`
    : run.sessionId && run.finishedAt && run.targetSnapshot?.canVerify
    ? `<button type="button" class="ghost btn-sm" data-schedule-verify="${esc(run.id)}" data-verification-session="${esc(run.sessionId)}">동작 검증</button>` : '';
  const resultLink = run.hasAppOutput
    ? `<a href="${esc(hubAuthUrl(`/api/schedules/${encodeURIComponent(run.scheduleId)}/runs/${encodeURIComponent(run.id)}/result`))}" target="_blank" rel="noopener noreferrer" data-schedule-result>결과 열기</a>` : '';
  const durSec = run.startedAt && run.finishedAt ? Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000)) : null;
  const durTxt = durSec == null ? '' : durSec >= 60 ? ` · ${Math.floor(durSec / 60)}분 ${durSec % 60}초` : ` · ${durSec}초`;
  const check = { pass: '자동 검증 통과', fail: '자동 검증 실패', unknown: '자동 검증 확인 필요' }[run.verificationStatus];
  const uncertain=run.reason==='WORKER_UNCERTAIN' && run.status==='interrupted';
  const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const parent = run.parentRunId && schedules.find(s => s.id === run.parentScheduleId);
  const linked = run.parentRunId || run.retryOf || run.retryable || schedules.some(s => s.trigger?.target === run.scheduleId);
  const trace = local && linked ? `<details><summary>실행 ID</summary>
    <p class="schedule-target">${esc(run.id)}</p>
    ${run.parentRunId ? `<p class="schedule-target">선행 실행 · ${esc(parent?.name || run.parentScheduleId)} · ${esc(run.parentRunId)}</p>` : ''}
    ${run.retryOf ? `<p class="schedule-target">원래 실패 실행 · ${esc(run.retryOf)}</p>` : ''}</details>` : '';
  const retry = local && run.status === 'failed' && run.retryable === true
    ? `<button type="button" class="btn-sm" data-retry-step="${esc(run.id)}" ${retrying ? 'disabled' : ''}>${retrying ? '요청 중…' : '이 단계만 다시 실행'}</button>` : '';
  const notice=uncertain ? `<p>실행 결과를 확인할 때까지 다음 스케줄이 대기합니다.</p>
    ${local?`<button type="button" class="btn-sm" data-confirm-ended="${esc(run.id)}">실행 종료 확인</button>`:''}`
    : run.reason==='USER_CONFIRMED_END'?'<p>사용자가 실행 종료를 확인했습니다.</p>':'';
  const missed = run.missedFromAt && run.missedThroughAt ? `<p class="schedule-target">누락 구간 · ${esc(scheduleDate(run.missedFromAt))}${run.missedThroughAt===run.missedFromAt?'':' ~ '+esc(scheduleDate(run.missedThroughAt))}${run.status==='skipped'?'':' · 한 번 실행'}</p>` : '';
  const heldNote = run.reason === 'HELD' ? '<p class="structured-tool-detail">⏸ 일시 보류됨 · 전달 보류 상태로 이번 실행을 건너뛰었습니다.</p>' : '';
  const detailsSummary = run.reason === 'HELD' ? '일시 보류됨 · 상세 로그' : '실행 결과 요약';
  const result = summary || (!linked && local) || run.reason
    ? `<details class="sch-run-details"><summary>${detailsSummary}</summary><div class="sch-run-details-body">${heldNote}${summary}${run.reason ? `<code>${esc(run.reason)}</code>` : ''}${!linked && local ? `<p class="schedule-target">실행 ID · ${esc(run.id)}</p>` : ''}</div></details>` : '';
  return `<li data-run-id="${esc(run.id)}">${issue}<div class="schedule-row">
    <strong>${run.retryOf ? '단계 재실행' : run.trigger === 'manual' ? '즉시 실행' : run.trigger === 'event' ? '이벤트 실행' : '예약 실행'}</strong>
    ${scheduleRunBadge(run)} ${run.targetSnapshot?.usedFallback ? '<span>대체 계정 사용</span>' : ''}<time>${esc(scheduleDate(run.startedAt || run.createdAt))}${esc(durTxt)}</time>
    </div>${notice}${missed}
    ${termLink || sessionLink || resultLink || verify || retry ? `<div class="schedule-row">${retry}${resultLink}${termLink}${sessionLink}${verify}</div>` : ''}
    ${check && check!==failure ? `<p>${check}</p>` : !check && run.status === 'succeeded' ? '<p class="structured-tool-detail">실행 종료 상태입니다. 수정·테스트 성공 여부는 실제 도구 결과를 확인하세요.</p>' : ''}
    ${scheduleArchiveNote(run)}${result}${trace}</li>`;
}

document.addEventListener('click', event => {
  const app = event.target.closest('[data-schedule-app-check]');
  if (app) {
    const appId = app.dataset.scheduleAppCheck;
    const drawer = openDrawer({ title:'앱 검증 기록', focus:true, bodyHTML:'<section data-app-checks></section>' });
    mountBehaviorVerification($('[data-app-checks]',drawer), '/api/apps/'+encodeURIComponent(appId)+'/behavior-verification',
      { appId }, app.dataset.appRun);
    return;
  }
  const verify = event.target.closest('[data-schedule-verify]');
  if (verify) {
    openSessionVerification(verify.dataset.verificationSession, verify.dataset.scheduleVerify);
    return;
  }
  const result = event.target.closest('[data-schedule-result]');
  if (result && window.isTauriHost?.() && window.openExternalUrl) {
    event.preventDefault();
    void window.openExternalUrl(result.href);
    return;
  }
  const termLink = event.target.closest('[data-schedule-term]');
  if (termLink && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    select({ kind: 'term', id: Number(termLink.dataset.scheduleTerm) });
    return;
  }
  const link = event.target.closest('[data-schedule-session]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  select({ kind: 'recent', id: link.dataset.scheduleSession, sessionAgent: link.dataset.scheduleCli }, 'chat');
});
