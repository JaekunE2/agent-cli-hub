function scheduleRunBadge(run) {
  if (!run) return '—';
  const labels = {
    queued: '대기 중', starting: '시작 중', running: '실행 중', succeeded: '실행 완료',
    failed: '실패', skipped: '건너뜀', cancelled: '취소됨', interrupted: '중단됨',
  };
  const status = run.reason === 'WORKER_UNCERTAIN' ? '실행 확인 필요' : labels[run.status] || run.status;
  const tone = { succeeded: 'ok', failed: 'danger', interrupted: 'danger', running: 'ok' }[run.status] || 'warn';
  return `<span class="schedule-badge ${tone}">${esc(status)}</span>`;
}

function openScheduleHistory(item, onClose) {
  let generation = 0;
  let pages = 1, fallback;
  const drawer = openDrawer({
    title: '실행 이력',
    focus: true,
    onClose: () => { generation++; clearTimeout(fallback); onClose?.(); },
    bodyHTML: `<h3>${esc(item.name)}</h3><p role="status" data-run-error></p>
      <ol class="schedule-runs" aria-label="실행 이력" aria-live="polite"></ol><p data-run-empty hidden>아직 실행 이력이 없습니다.</p>
      <button type="button" data-run-more hidden>이전 실행 더 보기</button>`,
  });
  const error = $('[data-run-error]', drawer);
  const more = $('[data-run-more]', drawer);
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
        seq ??= page.seq;
        rows.push(...page.items);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      error.textContent = '';
      $('[data-run-empty]', drawer).hidden = rows.length > 0;
      const list = $('.schedule-runs', drawer);
      list.innerHTML = [...new Map(rows.map(row => [row.id, row])).values()].map(scheduleRunRow).join('');
      more.hidden = !cursor;
      if (rows.some(row => row.reason==='WORKER_UNCERTAIN'||['queued','starting','running'].includes(row.status))) {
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
    const button=event.target.closest('[data-confirm-ended]');
    if(!button || button.disabled || !confirm('실행이 끝난 것을 직접 확인했나요? 기존 작업을 종료하거나 재전송하지 않고 대기 중인 다음 스케줄을 시작합니다.'))return;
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

function scheduleRunRow(run) {
  const summary = [run.outputSummary, run.errorSummary].filter(Boolean)
    .map(text => `<pre>${esc(text)}</pre>`).join('');
  const result = summary ? `<details${run.errorSummary ? ' open' : ''}><summary>실행 결과 요약</summary>${summary}</details>` : '';
  const termId = run.targetSnapshot?.termId ? String(run.targetSnapshot.termId) : '';
  const liveTerm = termId && (state.terms || []).find(t => String(t.id) === termId && t.exited === null);
  const termLink = liveTerm
    ? `<a href="#term:${encodeURIComponent(termId)}" data-schedule-term="${esc(termId)}">세션 보기</a>` : '';
  const sessionLink = run.sessionId
    ? `<a href="#recent:${encodeURIComponent(run.sessionId)}:chat" data-schedule-session="${esc(run.sessionId)}" data-schedule-cli="${esc(run.targetSnapshot?.cli || '')}">대화 열기</a>` : '';
  const verify = run.sessionId && run.finishedAt && run.targetSnapshot?.canVerify
    ? `<button type="button" class="ghost btn-sm" data-schedule-verify="${esc(run.id)}" data-verification-session="${esc(run.sessionId)}">동작 검증</button>` : '';
  const resultLink = run.hasAppOutput
    ? `<a href="/api/schedules/${encodeURIComponent(run.scheduleId)}/runs/${encodeURIComponent(run.id)}/result?t=${encodeURIComponent(TOKEN)}" target="_blank" rel="noopener noreferrer" data-schedule-result>결과 열기</a>` : '';
  const durSec = run.startedAt && run.finishedAt ? Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000)) : null;
  const durTxt = durSec == null ? '' : durSec >= 60 ? ` · ${Math.floor(durSec / 60)}분 ${durSec % 60}초` : ` · ${durSec}초`;
  const check = { pass: '자동 검증 통과', fail: '자동 검증 실패', unknown: '자동 검증 확인 필요' }[run.verificationStatus];
  const uncertain=run.reason==='WORKER_UNCERTAIN' && run.status==='interrupted';
  const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const notice=uncertain ? `<p>실행 결과를 확인할 때까지 다음 스케줄이 대기합니다.</p>
    ${local?`<button type="button" class="btn-sm" data-confirm-ended="${esc(run.id)}">실행 종료 확인</button>`:''}`
    : run.reason==='USER_CONFIRMED_END'?'<p>사용자가 실행 종료를 확인했습니다.</p>':'';
  return `<li><div class="schedule-row">
    <strong>${run.trigger === 'manual' ? '즉시 실행' : run.trigger === 'event' ? '이벤트 실행' : '예약 실행'}</strong>
    ${scheduleRunBadge(run)} ${run.targetSnapshot?.usedFallback ? '<span>대체 계정 사용</span>' : ''}<time>${esc(scheduleDate(run.startedAt || run.createdAt))}${esc(durTxt)}</time>
    </div>${check ? `<p>${check}</p>` : run.status === 'succeeded' ? '<p class="structured-tool-detail">실행 종료 상태입니다. 수정·테스트 성공 여부는 실제 도구 결과를 확인하세요.</p>' : ''}${notice}${run.reason && !check && !notice ? `<p><code>${esc(run.reason)}</code></p>` : ''}${result}${termLink || sessionLink || resultLink || verify ? `<div class="schedule-row">${termLink}${sessionLink}${resultLink}${verify}</div>` : ''}</li>`;
}

document.addEventListener('click', event => {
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
