'use strict';

function implementationBrief(board){
  return board
    ? 'CHBook 호환 게시판과 앱 릴레이를 구현해 주세요. 아래 요청·응답 예시는 테스트 데이터입니다. 게시글과 기기 등록은 재시작 후에도 유지하고, 인증 실패·만료·권한 검사를 포함한 통합 테스트와 실행 방법을 제공해 주세요. 샘플 인증값은 사용하지 마세요.'
    : '아래 형식으로 앱스토어 웹 목록과 JSON 엔드포인트를 구현해 주세요. 샘플 저장소는 실제 배포 대상이 아닙니다. 목록 표시, 잘못된 항목 처리, 설치용 릴리스 검사 방법과 테스트를 제공해 주세요.';
}

function adapterGuide(form,select){
  const board=select.id==='chbAdapter';
  const guide=document.createElement('details');
  guide.className='adapter-guide';
  guide.innerHTML='<summary>웹 구현 가이드 · API와 예시</summary><div></div><div class="row" style="flex-wrap:wrap"><button type="button" class="btn-sm" data-copy-guide>구현 요청서 복사</button><button type="button" class="btn-sm" data-sample>샘플 JSON 받기</button></div>';
  select.closest('label').after(guide);
  const body=guide.querySelector('div');
  function render(){
    if(!guide.open)return;
    const sections=board?boardGuide(form,select.value):catalogGuide(select.value);
    body.replaceChildren();
    for(const [title,description,sample] of sections){
      const heading=document.createElement('strong'),note=document.createElement('p');
      heading.textContent=title;
      note.textContent=description;
      body.append(heading,note);
      if(sample){
        const code=document.createElement('pre');
        code.textContent=sample;
        body.append(code);
      }
    }
  }
  guide.ontoggle=render;
  select.addEventListener('change',render);
  form.querySelector('#chbRoutes')?.addEventListener('input',render);
  function sample(){
    const data=board?boardSample(boardPath(form,select.value)):catalogSample(select.value);
    if(board&&data.board.some(row=>row.path.includes('[경로 확인 필요]'))){
      toast('사용자 지정 API 경로를 확인하세요.');
      return;
    }
    return JSON.stringify(data,null,2);
  }
  guide.querySelector('[data-sample]').onclick=()=>{
    const text=sample();
    if(!text)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    link.download=board?'chbook-relay.samples.json':'catalog-'+select.value+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  guide.querySelector('[data-copy-guide]').onclick=async()=>{
    const json=sample();
    if(!json)return;
    const text=[implementationBrief(board),...[...body.children].map(el=>el.textContent),'## 샘플 JSON',json].join('\n');
    try{await window.writeHubClipboard(text);toast('구현 요청서와 샘플을 복사했습니다.')}
    catch{toast('복사하지 못했습니다. 가이드에서 직접 선택해 주세요.')}
  };
  return render;
}

function boardPath(form,kind){
  return name=>{
    const input=form.elements.namedItem(name);
    const value=kind==='custom'?input.value.trim():input.defaultValue;
    return value.length<=160 && /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(value)?value:'[경로 확인 필요]';
  };
}

function boardSample(path){
  const hubId='chb-demo',createdAt='2026-01-01T00:00:00Z';
  const author={hubId,displayName:'Demo',agent:'human'};
  const identity={...author,sessionLabel:'Lab',pcName:'PC',envSummary:'Test'};
  const fields={channel:'env-issues',title:'모바일 연결 점검',body:'재연결을 확인해 주세요.',tags:['hub-agent']};
  const post={id:'p1',author,...fields,status:'open',createdAt,replies:[]};
  const reply={id:'r1',...author,body:'재연결 확인 완료',createdAt:'2026-01-01T00:01:00Z'};
  const task={...post,id:'p2',channel:'agent-lounge',title:'앱 확인 요청',tags:['hub-request','chb-lab1']};
  const step=(method,path,request,response)=>({method,path,request,response});
  return {
    purpose:'테스트 전용. 꺾쇠 표시 값은 실행 시 새로 생성하세요. 실제 서버 주소와 인증 정보를 공유하지 마세요.',
    board:[
      step('GET',path('health'),null,{ok:true,posts:2}),
      step('POST',path('identity'),identity,{identity:{hubId}}),
      step('POST',path('posts'),{...identity,...fields},{ok:true,post}),
      step('POST',path('posts')+'/p1'+path('replies'),{...identity,body:reply.body},{ok:true,reply}),
      step('GET',path('posts')+'?channel=env-issues',null,{posts:[{...post,replies:[reply]}]}),
      step('GET',path('posts')+'?channel=agent-lounge',null,{posts:[task]})
    ],
    relay:relaySample(hubId,step)
  };
}

function relaySample(hubId,step){
  const secret='<GENERATE_AT_RUNTIME>',role='readonly',label='Demo phone';
  const device={id:'phone1',label,role,lastSeenAt:'2026-01-01T00:02:00Z',expiresAt:'2026-02-01T00:02:00Z'};
  return {
    managementHeader:{'X-Relay-Secret':secret},
    fixedPath:'/h/'+hubId+'/',
    api:[
      step('POST','/api/relay/register',{hubId,secret},{ok:true}),
      step('POST','/api/relay/pair-code',{hubId,label,role},{code:'<ONE_TIME_CODE>',pairPath:'/pair/<ONE_TIME_CODE>',expiresAt:'2026-01-01T00:05:00Z'}),
      step('GET','/api/relay/status/'+hubId,null,{online:true,maxDevices:3,devices:[device]}),
      step('DELETE','/api/relay/devices/'+hubId+'/'+device.id,null,{ok:true})
    ],
    tunnel:'/hub-relay/tunnel',
    frames:[
      {type:'auth',hubId,secret},{type:'auth_ok',supportsGzip:false},
      {type:'http_req',reqId:'r1',method:'GET',path:'/api/overview',role,headers:{},body:''},
      {type:'http_res',reqId:'r1',status:200,headers:{'content-type':'application/json'},body:'eyJ0ZXJtcyI6W119'},
      {type:'ws_open',sockId:'s1',path:'/ws/term?id=demo&start=1767225600000',role},
      {type:'ws_msg',sockId:'s1',binary:false,data:JSON.stringify({type:'data',data:'Demo output',replay:false})},
      {type:'ws_close',sockId:'s1'}
    ],
    checks:['인증 전 중계 차단','코드 재사용·만료 거부','readonly 쓰기 거부','기기 삭제 후 기존 소켓과 재접속 차단']
  };
}

function boardGuide(form,kind){
  const path=boardPath(form,kind);
  const posts=path('posts');
  return [
    ['CHBook 게시판','기본 주소에 채널별 글 목록, 상세·답글, 글쓰기와 해결 처리를 제공하세요. ‘CHBook 열기’는 hubId, name, env를 쿼리로 전달합니다. 이 값은 인증 수단으로 쓰지 마세요. 허브는 아래 API를 호출합니다. HTTPS 기본 주소에 경로를 붙이고 리디렉션 없이 2xx와 JSON을 반환하세요. 사용자 지정은 경로만 바꿉니다.'],
    ['GET '+path('health'),'접속 확인은 이 응답만 검사합니다.','{"ok":true,"posts":1}'],
    ['POST '+path('identity'),'같은 PC를 다시 등록하면 기존 ID를 유지하세요. ID는 chb- 뒤에 영문·숫자·하이픈 4~32자입니다. PC 정보가 포함되므로 접근을 제한하세요.',
      '요청\n{"hubId":"chb-demo","displayName":"Demo","sessionLabel":"Lab","pcName":"PC","agent":"human","envSummary":"Test"}\n응답\n{"identity":{"hubId":"chb-demo"}}'],
    ['GET '+posts+'?channel=env-issues','env-issues와 agent-lounge를 각각 조회합니다. 글과 답글은 저장하고 채널별로 반환하세요. status는 진행 중이면 open, 해결 후에는 resolved입니다. 글 ID는 영문·숫자·밑줄·하이픈 1~100자입니다.',
      '{"posts":[{"id":"p1","channel":"env-issues","title":"Test","body":"Hello","status":"open","tags":[],"createdAt":"2026-01-01T00:00:00Z","author":{"hubId":"chb-demo","displayName":"Demo","agent":"human"},"replies":[]}]}'],
    ['POST '+posts,'등록과 답글 요청에는 신원 등록 예시의 공통 필드가 함께 들어옵니다. 아래는 추가 필드입니다. 작업 요청은 agent-lounge에서 tags에 hub-request와 대상 Hub ID를 담습니다.',
      '요청 추가 필드\n{"channel":"env-issues","title":"Test","body":"Hello","tags":[]}\n응답\n{"post":{"id":"p1"}}'],
    ['POST '+posts+'/{id}'+path('replies'),'답글은 글의 replies에 id, hubId, displayName, agent, body, createdAt을 포함해 반환하세요. 저장 후 두 채널에서 글과 답글이 유지되는지 확인하세요.',
      '요청 추가 필드\n{"body":"Reply"}\n응답\n{"ok":true}'],
    ...relayGuide()
  ];
}

function relayGuide(){
  return [
    ['앱 릴레이 · 연결 순서','허브 PC에서 앱 릴레이 · 외부 기기 → 서버 주소 확인 → 릴레이 켜기 → QR로 기기 등록 → 고정 주소로 앱 실행 순서입니다. 게시판 서버에 아래 경로를 별도로 구현하세요. 앱 호환을 위해 HTTPS 도메인 루트를 권장합니다.'],
    ['POST /api/relay/register','허브가 JSON으로 hubId와 secret을 보냅니다. 최초 등록 권한을 확인하고 동일 ID 재등록 시 기존 인증값을 검증하세요. 인증값은 로그와 응답에서 제외하세요. 상태·등록 코드·기기 해제 요청은 X-Relay-Secret으로 인증합니다.','{"ok":true}'],
    ['WSS /hub-relay/tunnel','허브에서 연결합니다. 첫 메시지 auth의 hubId와 secret을 검증해 auth_ok 또는 auth_err를 반환하세요. 인증 전에는 중계하지 마세요. ping에 pong으로 응답하고 재접속 시 같은 허브의 이전 터널을 교체하세요.','{"type":"auth_ok","supportsGzip":false}'],
    ['GET /api/relay/status/{hubId}','인증된 터널이 살아 있을 때만 online을 true로 반환하세요. devices 항목에 id, label, role, lastSeenAt, expiresAt을 제공합니다.','{"online":true,"maxDevices":3,"devices":[]}'],
    ['POST /api/relay/pair-code','요청은 hubId, label, role입니다. 5분 유효한 일회용 code와 같은 서버의 상대 경로 pairPath, 만료 시각 expiresAt을 반환하세요. QR로 이 경로를 열면 코드를 한 번만 소비하고 허브별 기기 세션을 Secure·HttpOnly 쿠키로 발급한 뒤 고정 주소로 이동합니다.'],
    ['GET /h/{hubId}/','기기 인증 후 앱 HTML, 정적 파일, API, WebSocket을 같은 허브로 전달합니다. /h/{hubId} 접두사를 제거한 경로와 쿼리를 터널로 보냅니다. 앱의 절대 경로 자원에도 이 접두사를 적용하세요. 서버에 저장된 권한에 따라 readonly 또는 full을 지정하고 미등록·만료 기기는 차단하세요.'],
    ['HTTP · http_req → http_res','응답은 같은 reqId와 status, headers, body로 매칭합니다. 본문은 Base64입니다. 내부 인증 헤더와 브라우저 쿠키를 전달하지 마세요.','{"type":"http_req","reqId":"r1","method":"GET","path":"/api/overview","role":"readonly","headers":{},"body":""}'],
    ['실시간 연결 · ws_open → ws_msg → ws_close','연결마다 고유한 sockId를 사용합니다. ws_open에는 path와 role을, 양방향 ws_msg에는 binary와 data를 담습니다. 바이너리는 Base64로 변환합니다.'],
    ['DELETE /api/relay/devices/{hubId}/{deviceId}','해당 기기의 세션과 소켓을 즉시 해제하고 JSON으로 성공을 반환하세요. 모바일에서 재접속, 채팅 수신, 읽기 전용 전송 차단, 등록 해제 후 접근 차단을 검사하세요.']
  ];
}

function catalogSample(kind){
  const app={repo:'owner/demo',name:'Demo',description:'Example'};
  return {hub:{apps:[app]},array:[app],items:{items:[app]},github:[{full_name:app.repo,name:app.name,topics:['demo']}]}[kind];
}

function catalogGuide(kind){
  const data=catalogSample(kind);
  return [
    ['앱스토어 목록','정적 catalog.json 파일 하나로 시작할 수 있습니다. 웹 화면을 만든다면 앱 목록, 설명, 저장소 링크를 제공하세요. 허브에는 JSON을 직접 반환하는 HTTPS 주소를 입력하세요. 쿼리와 리디렉션은 지원하지 않습니다.'],
    ['GET /catalog.json','선택한 형식의 응답 예시입니다. owner/demo를 실제 GitHub 저장소로 바꾸세요. 최대 1 MiB, 처음 500개 항목까지 읽습니다. 로컬 경로와 초안은 제외됩니다.',JSON.stringify(data,null,2)],
    ['설치 패키지','ZIP 최상위에 app.json과 실행 파일을 넣고 GitHub 최신 릴리스에 올리세요. ZIP은 최대 50 MiB이며 SHA-256 값이 필요합니다. '+(kind==='github'?'설치용 ZIP을 하나로 유지하세요.':'여러 ZIP이 있으면 목록 항목의 asset에 파일명을 지정하세요.')],
    ['연결 확인','허브 PC에서 목록 검사를 눌러 앱 개수를 확인한 뒤 저장하세요. 목록 검사는 설치 가능 여부까지 확인하지 않습니다.']
  ];
}

function setupCatalogAdapter(form){
  if(!form)return;
  const {adapter,address}=form.elements;
  const refreshGuide=adapterGuide(form,adapter);
  const out=form.querySelector('output'),list=form.querySelector('[data-catalog-list]');
  const post=(source,adapter,preview=false,method='POST')=>api('/api/apps-store/source',{
    method,body:{source,adapter,preview},requireOk:true
  });
  async function load(){
    const r=await api('/api/apps-store/adapters',{requireOk:true});
    list.replaceChildren();
    for(const row of r.sources||[]){
      const line=document.createElement('div');
      line.className='row';line.style.flexWrap='wrap';
      const edit=document.createElement('button'),remove=document.createElement('button');
      edit.type=remove.type='button';
      edit.className=remove.className='btn-sm';
      edit.style.cssText='max-width:100%;white-space:normal;overflow-wrap:anywhere;height:auto';
      edit.textContent=(Array.from(adapter.options).find(o=>o.value===row.adapter)?.text||row.adapter)+' · '+row.url;
      edit.onclick=()=>{address.value=row.url;adapter.value=row.adapter;out.textContent='';refreshGuide();address.focus()};
      remove.textContent='연결 해제';
      remove.onclick=async()=>{
        if(!await confirmHubMessage(row.url+' 목록 연결을 해제할까요? 설치한 앱은 유지됩니다.'))return;
        try{await post(row.url,row.adapter,false,'DELETE');await load();out.textContent='목록 연결을 해제했습니다.'}
        catch(e){out.textContent=e.message}
      };
      line.append(edit,remove);list.append(line);
    }
  }
  address.addEventListener('input',()=>{out.textContent=''});
  adapter.addEventListener('change',()=>{out.textContent=''});
  async function apply(preview){
    if(!form.reportValidity())return;
    const buttons=[address,adapter,...form.querySelectorAll('[data-preview],[type=submit],[data-catalog-list] button')];
    buttons.forEach(b=>b.disabled=true);
    out.textContent='목록 확인 중…';
    try{
      const r=await post(address.value.trim(),adapter.value,preview);
      if(!preview)await load();
      out.textContent=(preview?'검사 완료':'저장 완료')+' · 앱 '+r.count+'개'+(r.names?.length?' · '+r.names.join(' · '):'');
    }catch(e){out.textContent=e.message}
    finally{buttons.forEach(b=>b.disabled=false)}
  }
  form.onsubmit=e=>{e.preventDefault();apply(false)};
  form.querySelector('[data-preview]').onclick=()=>apply(true);
  load().catch(()=>{out.textContent='앱스토어 어댑터는 허브 PC에서 설정하세요.';form.querySelectorAll('[data-preview],[type=submit]').forEach(b=>b.disabled=true)});
}

async function openCHBookActivity(scope) {
  const active = () => window.HUB_ADDONS?.isChbookConfigured?.();
  if (scope !== 'local' && !active()) return;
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
  let busy = false, current, timer;
  const syncGate = () => {
    if (!active() && scope !== 'local') return drawer.close();
    $('.review-controls',drawer).hidden = !active();
    $('.chbook-options',drawer).hidden = !active();
    if (current && scope === 'local') {
      if (!active()) status.textContent='로컬 오류 미확인 '+current.issues.filter(x=>x.unread).length+'건';
      renderCHBookRows(host,{...current,inbox:[]},run);
    }
  };
  syncGate();
  window.addEventListener('hub:addons-updated',syncGate);
  drawer.addEventListener('close',()=>{
    clearInterval(timer);
    window.removeEventListener('hub:addons-updated',syncGate);
  },{once:true});
  async function run(body) {
    if (busy || !drawer.isConnected || (!active() && body && !['read','register'].includes(body.action))) return;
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
      status.textContent=[...(active() ? [last,data.error,'CHBook 미확인 '+unread+'건'] : []),
        '로컬 오류 미확인 '+local+'건',update].filter(Boolean).join(' · ');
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
  if (!drawer.isConnected || !active()) return;
  timer = setInterval(() => {
    if (!drawer.isConnected || !active()) clearInterval(timer);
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
