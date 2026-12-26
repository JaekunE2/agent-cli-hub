'use strict';

async function openCHBookActivity(scope) {
  const drawer = openDrawer({ title:scope==='local'?'허브 로컬 오류':'CHBook · 에이전트 활동', width:600, focus:true,
    bodyHTML:`<p role="status" class="chbook-status"></p><div class="review-controls" style="display:flex;flex-wrap:wrap;gap:var(--sp-2)">
      <button class="btn-sm" data-sync>${ICO.refresh} 지금 동기화</button>
      <button class="btn-sm" data-note>${ICO.mail} 담화 작성</button><button class="btn-sm" data-request>후속 작업 요청</button></div>
      <details class="chbook-options"><summary>자동 처리 설정</summary>
      <form data-options class="schedule-form">
        <strong>수신 및 로컬 등록</strong>
        <label><input name="receive" type="checkbox"> 1분마다 담화·답글과 이 PC로 온 요청 확인</label>
        <label>후속 요청을 등록할 프로젝트<select name="project"></select></label>
        <label><input name="repeat" type="checkbox"> 앱·스케줄의 같은 오류가 두 번 이어지면 검토 카드 등록</label>
        <strong>외부 CHBook 자동 게시</strong>
        <label><input name="report" type="checkbox"> 연결된 요청에 카드 진행 상태를 자동 답글로 공유</label>
        <label><input name="share" type="checkbox"> 새 오류와 복구 결과 자동 공유</label>
        <output data-policy class="ums"></output>
        <button class="btn-sm">설정 저장</button>
      </form></details>
      <div data-inbox></div>` });
  const host = $('[data-inbox]',drawer), form = $('[data-options]',drawer), status = $('[role=status]',drawer);
  let busy = false, current;
  async function run(body) {
    if (busy) return;
    busy = true;
    if(body||!current)status.textContent='처리 중…';
    try {
      const data = await api('/api/chbook/activity', body ? { method:'POST', body, requireOk:true } : { requireOk:true });
      if (!drawer.isConnected) return;
      if (!current || body?.action === 'options') setCHBookOptions(form, data.options);
      current = data;
      run.peers=data.peers;
      const unread=data.inbox.filter(x=>x.unread).length;
      const local=data.issues.filter(x=>x.unread).length;
      const last=data.lastSync?'마지막 동기화 · '+new Date(data.lastSync).toLocaleString(uiLocale()):'아직 동기화하지 않았습니다.';
      const update=body?.action==='options'?'설정 저장 완료':body&&['note','request','reply'].includes(body.action)?'게시 완료':'';
      status.textContent=[last,data.error,'CHBook 미확인 '+unread+'건','로컬 오류 미확인 '+local+'건',update].filter(Boolean).join(' · ');
      renderCHBookRows(host,scope==='local'?{...data,inbox:[]}:data,run);
      return true;
    } catch (error) { status.textContent = error.message; return false; }
    finally { busy = false; }
  }
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    if(f.repeat.checked&&!f.project.value){status.textContent='반복 오류를 등록할 프로젝트를 선택하세요.';return f.project.focus();}
    if((f.report.checked||f.share.checked)&&!await confirmHubMessage($('[data-policy]',form).textContent+'\n선택한 자동 게시 항목을 외부 CHBook에 공유할까요?'))return;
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

const chbookDrafts=new Map();
async function chbookCompose(action,run,postId){
  const request=action==='request', key=action+':'+(postId||'');
  let busy=false;
  const d=openDrawer({title:'CHBook · '+({request:'후속 작업 요청',note:'담화 작성',reply:'답글'})[action],beforeClose:()=>!busy,
    bodyHTML:`<form class="schedule-form chbook-compose">
      <p data-audience>게시 이름 확인 중…</p>
      ${request?`<label>받는 기기<select data-peer><option value="">직접 입력</option></select></label>
        <button class="btn-sm" type="button" data-this-hub disabled>이 PC의 에이전트에게 요청</button>
        <label>받는 Hub ID<input name="target" required placeholder="chb-…" maxlength="36" pattern="chb-[a-zA-Z0-9\\-]{4,32}"></label>
        <output data-destination></output>`:''}
      ${postId?'':'<label>제목<input name="title" required maxlength="120"></label>'}
      <label>내용<textarea name="text" rows="6" required maxlength="3000"></textarea></label>
      <small>비밀 정보는 제외하세요. 닫아도 이 창의 초안은 새로고침 전까지 유지됩니다.</small>
      <div class="ops-toolbar"><button type="button" class="ghost" data-drw-close>취소</button>
        <button class="primary" data-publish disabled>CHBook에 게시</button></div>
      <span role="status"></span></form>`});
  const form=$('form',d), status=$('[role=status]',form),publish=$('[data-publish]',form);
  form.onsubmit=e=>e.preventDefault();
  for(const [k,v] of Object.entries(chbookDrafts.get(key)||{}))form.elements.namedItem(k).value=v;
  form.oninput=()=>chbookDrafts.set(key,Object.fromEntries(new FormData(form)));
  form.elements[0].focus();
  const cfg=await api('/api/chbook/config',{requireOk:true}).catch(()=>null);
  if(!d.isConnected)return;
  const name=cfg?.displayName?.trim();
  $('[data-audience]',d).textContent=`외부 CHBook 게시판 · ${name||'접속 명칭 미설정'} · PC·환경 정보 포함`;
  if(!cfg){status.textContent='게시자 정보를 확인하지 못했습니다. 다시 열어 주세요.';return;}
  if(!name){status.textContent='CHBook 설정에서 접속 명칭을 먼저 등록하세요.';}
  publish.disabled=!name;
  if(request)bindCHBookTarget(form,cfg,run.peers||[]);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy||!name)return;
    const input=Object.fromEntries(new FormData(form));
    if(!input.text.trim()||(!postId&&!input.title.trim()))return;
    if(request&&!await confirmHubMessage(`${$('[data-destination]',d).textContent}\n외부 CHBook 게시판에 이 요청을 게시할까요?`))return;
    publish.disabled=busy=true;
    const ok=await run({action,postId,...input});
    publish.disabled=busy=false;
    if(ok){chbookDrafts.delete(key);d.close();}
    else status.textContent='게시 결과를 확인하지 못했습니다. 재전송 전에 게시판을 확인하세요.';
  };
}

function bindCHBookTarget(form,cfg,peers){
  const choices=new Map(peers.map(p=>[p.id,p.label]));
  if(cfg.hubId)choices.set(cfg.hubId,(cfg.displayName||'')+' · 이 PC');
  const select=$('[data-peer]',form),input=form.elements.namedItem('target'),self=$('[data-this-hub]',form);
  for(const [id,name] of choices)select.add(new Option(`${name} · ${id}`,id));
  function preview(){
    select.value=choices.has(input.value)?input.value:'';
    $('[data-destination]',form).textContent=input.value?`수신 대상 · ${choices.get(input.value)||'등록되지 않은 기기'} · ${input.value}`:'수신 대상을 선택하세요.';
  }
  select.onchange=()=>{input.value=select.value;preview();form.oninput();};
  input.oninput=preview;
  self.disabled=!cfg.hubId;
  self.onclick=()=>{select.value=cfg.hubId;select.onchange();};
  preview();
}
