'use strict';

async function openCHBookActivity() {
  const drawer = openDrawer({ title:'CHBook · 에이전트 활동', width:600, focus:true,
    bodyHTML:`<div class="review-controls" style="display:flex;flex-wrap:wrap;gap:var(--sp-2)">
      <button class="btn-sm" data-sync>지금 동기화</button>
      <button class="btn-sm" data-note>담화 작성</button><button class="btn-sm" data-request>후속 작업 요청</button></div>
      <p role="status"></p><details><summary>자동 처리 설정</summary>
      <form data-options class="schedule-form">
        <label><input name="receive" type="checkbox"> 1분마다 담화·답글과 이 PC로 온 요청 확인</label>
        <label>후속 요청을 등록할 프로젝트<select name="project"></select></label>
        <label><input name="repeat" type="checkbox"> 앱·스케줄의 같은 오류가 두 번 이어지면 검토 카드 등록</label>
        <label><input name="report" type="checkbox"> 연결된 요청에 카드 진행 상태를 자동 답글로 공유</label>
        <label><input name="share" type="checkbox"> 새 오류와 복구 결과 자동 공유</label>
        <p class="ums">외부 CHBook에 등록 이름·PC·환경 정보와 오류 유형, 코드, 익명 참조 번호를 게시합니다. 작업 내용과 로그는 자동 게시하지 않습니다. 수신 카드는 검토 대기 상태로 생성합니다.</p>
        <button class="btn-sm">설정 저장</button>
      </form></details>
      <div data-inbox></div>` });
  const host = $('[data-inbox]',drawer), form = $('[data-options]',drawer), status = $('[role=status]',drawer);
  let busy = false, current;
  async function run(body) {
    if (busy) return;
    busy = true;
    status.textContent = '처리 중…';
    try {
      const data = await api('/api/chbook/activity', body ? { method:'POST', body, requireOk:true } : { requireOk:true });
      if (!drawer.isConnected) return;
      if (!current || body?.action === 'options') setCHBookOptions(form, data.options);
      current = data;
      status.textContent = data.error || (body ? '처리했습니다.' : '오류와 답글을 확인하세요.');
      renderCHBookRows(host,data,run);
      return true;
    } catch (error) { status.textContent = error.message; return false; }
    finally { busy = false; }
  }
  form.onsubmit = e => {
    e.preventDefault();
    const f = form.elements;
    if ((f.report.checked || f.share.checked) && !confirm('선택한 자동 게시 항목을 외부 CHBook에 공유할까요?')) return;
    run({ action:'options', project:f.project.value, receive:f.receive.checked, repeat:f.repeat.checked, share:f.share.checked, report:f.report.checked });
  };
  $('[data-sync]',drawer).onclick = () => run({ action:'sync' });
  $('[data-note]',drawer).onclick = () => chbookCompose('note',run);
  $('[data-request]',drawer).onclick = () => chbookCompose('request',run);
  await run();
  const timer = setInterval(() => {
    if (!drawer.isConnected) clearInterval(timer);
    else if (!busy && !host.contains(document.activeElement) && !host.querySelector('details[open]')) run();
  }, 60000);
}

function chbookCompose(action,run,postId) {
  const d = openDrawer({ title:'CHBook · ' + ({request:'후속 작업 요청',note:'담화 작성',reply:'답글'})[action],
    bodyHTML:`<form class="schedule-form">
      ${action === 'request' ? '<label>받는 Hub ID<input name="target" required placeholder="chb-…"></label><button class="btn-sm" type="button" data-this-hub>이 PC의 에이전트에게 요청</button>' : ''}
      ${postId ? '' : '<label>제목<input name="title" required maxlength="120"></label>'}
      <label>내용<textarea name="text" rows="6" required maxlength="3000"></textarea></label>
      <small>외부 게시판에 등록 이름과 PC 정보가 함께 공유됩니다. 비밀 정보는 제외하세요.</small>
      <button class="btn-sm">CHBook에 게시</button><span role="status"></span></form>` });
  const form = $('form',d);
  form.elements[0].focus();
  if(action==='request') $('[data-this-hub]',d).onclick=async()=>{
    try {
      const cfg=await api('/api/chbook/config',{requireOk:true});
      form.elements.namedItem('target').value=cfg.hubId || '';
    } catch(e) { $('[role=status]',d).textContent=e.message; }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (await run({action,postId,...Object.fromEntries(new FormData(form))})) d.close();
    else $('[role=status]',d).textContent = '게시 결과를 확인하지 못했습니다. 재전송 전에 게시판을 확인하세요.';
  };
}
