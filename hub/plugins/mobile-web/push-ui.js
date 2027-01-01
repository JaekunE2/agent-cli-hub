'use strict';
window.HubSessionPush.open = function openPush() {
  const push=window.HubSessionPush;
  let device,busy=false,refreshPending=false,permission;
  const drawer=openDrawer({title:'세션 푸시 알림',width:420,focus:true,
    bodyHTML:`<section class="ops-stack push-device">
      <strong>앱을 닫아도 알림 받기</strong>
      <div>일반 세션의 답변, 확인 요청, 실패와 중단을 알려드립니다. 알림을 누르면 대화가 열립니다.</div>
      <div role="status" aria-live="polite" aria-atomic="true">
        <dl><dt>알림 권한</dt><dd class="badge" data-push="permission"></dd>
          <dt>기기 등록</dt><dd class="badge" data-push="registration"></dd></dl>
        <div data-push="message"></div>
      </div>
      <button type="button" data-push="replies" hidden></button>
      <small class="ums" data-push="duration" hidden></small>
      <button type="button" data-push="test" hidden>테스트 알림 보내기</button>
      <button type="button" class="primary" data-push="toggle" hidden></button>
      <small class="ums">첫 요청에서 만든 세션명도 잠금 화면에 보일 수 있습니다. 알림을 받으려면 Hub 서버를 켜 두세요.</small>
    </section>`});
  const status=$('[role=status]',drawer), toggle=$('[data-push=toggle]',drawer), test=$('[data-push=test]',drawer);
  const messageBox=$('[data-push=message]',drawer), replies=$('[data-push=replies]',drawer);
  const duration=$('[data-push=duration]',drawer);
  let timer;
  function replyControls(on) {
    clearTimeout(timer);
    replies.hidden=duration.hidden=!on || !device?.access?.replySupported || !!window.HUB_RELAY_READONLY;
    if (replies.hidden) return;
    const expires=device.access.replyUntil;
    const active=expires>Date.now();
    duration.textContent=active
      ? '답장 허용 중 · '+new Date(expires).toLocaleTimeString()+'까지. 완료 알림 한 건당 5분 안에 한 번만 보낼 수 있습니다.'
      : '현재는 알림만 받습니다. 답장은 허용 후 1시간 동안 완료 알림 한 건당 5분 안에 한 번만 보낼 수 있습니다.';
    if (active) timer=setTimeout(()=>replyControls(on),expires-Date.now()+10);
    replies.textContent=active?'답장 권한 철회':'이 기기에서 1시간 답장 허용';
    replies.onclick=async()=>{
      if (busy) return;
      if (active) return run('revoke');
      const ok=await confirmHubAction({title:'알림 답장 허용',action:'1시간 허용',
        detail:'이 기기에서 일반 세션의 완료 알림에 답장할 수 있습니다. 답장을 보낼 때 내용을 다시 확인하며, Hub 서버를 재시작하면 권한이 사라집니다.'});
      if (ok && drawer.isConnected && !busy) await run('allow');
    };
  }
  function badge(key,label,tone='') {
    const el=$('[data-push='+key+']',drawer);
    el.className='badge '+tone;
    el.textContent=label;
  }
  const hint=()=>window.HUB_RELAY_READONLY?'읽기 전용 기기에서는 알림과 답장을 설정할 수 없습니다.'
    : !isSecureContext ? 'HTTPS 주소로 Hub에 접속하세요.'
    : !navigator.serviceWorker || !window.Notification || !window.PushManager ?
      '이 브라우저에서는 지원하지 않습니다. iPhone은 홈 화면에 추가한 앱에서 여세요.'
    : Notification.permission==='denied' ? '기기 또는 브라우저 설정에서 Hub 알림을 허용하고 다시 시도하세요.' : '';
  async function run(action,refresh=false) {
    if (busy) { if (!action) refreshPending=true; return; }
    busy=toggle.disabled=test.disabled=replies.disabled=true;
    status.setAttribute('aria-busy','true');
    if (!action) badge('registration','확인 중');
    messageBox.textContent=action==='test'?'테스트 알림 전송 중…':action==='enable'?'기기 등록 중…':
      action==='disable'?'기기 등록 해제 중…':'알림 설정 확인 중…';
    let message='';
    try {
      if (!hint()) {
        if (!action) device=await push.load(refresh);
        else await device[action]();
        if (action==='test') message='푸시 서비스가 요청을 받았습니다. 기기 알림을 확인하세요.';
        else if (action==='allow') message='답장을 허용했습니다. 완료 알림에서 답장 작성을 선택하세요.';
        else if (action==='revoke') message='답장 권한을 철회했습니다. 이미 받은 알림에서도 답장할 수 없습니다.';
        else if (device.repair && !action) message='기기 연결이 만료됐습니다. 알림을 다시 켜세요.';
      }
    } catch (error) {
      message=push.error(error);
      if (!action || error.message==='key') device=null;
    } finally {
      busy=toggle.disabled=test.disabled=replies.disabled=false;
      const reason=hint(), on=!reason && !!device && push.enabled();
      permission=window.Notification?.permission;
      if (permission==='denied') badge('permission','차단됨','warn');
      else if (reason) badge('permission','사용 불가','warn');
      else if (permission==='granted') badge('permission','허용됨','ok');
      else badge('permission','허용 전');
      if (reason || !device) badge('registration','확인 불가','warn');
      else if (on) badge('registration','등록됨','ok');
      else badge('registration','미등록');
      messageBox.textContent=reason || message || (on?'테스트 알림으로 수신을 확인하세요.':
        permission==='granted'?'알림을 켜면 이 기기를 Hub에 등록합니다.':'알림을 켠 뒤 브라우저에서 허용을 선택하세요.');
      status.setAttribute('aria-busy','false');
      toggle.hidden=!!reason;
      toggle.textContent=!device?'다시 시도':on?'알림 끄기':'알림 켜기';
      toggle.onclick=()=>run(!device?null:on?'disable':'enable');
      test.hidden=!device || !on;
      if (drawer.isConnected) replyControls(on);
      toggle.classList.toggle('primary',!on);
      test.classList.toggle('primary',on);
      if (refreshPending && drawer.isConnected) {
        refreshPending=false;
        await run(null,true);
      }
    }
  }
  const refresh=push.refresh=repair=>run(null,repair);
  const recheck=()=>{
    if (!busy && !document.hidden && permission!==window.Notification?.permission) void run();
  };
  window.addEventListener('focus',recheck);
  document.addEventListener('visibilitychange',recheck);
  drawer.addEventListener('close',()=>{
    clearTimeout(timer);
    window.removeEventListener('focus',recheck);
    document.removeEventListener('visibilitychange',recheck);
    if (push.refresh===refresh) delete push.refresh;
  });
  test.onclick=()=>run('test');
  void run();
};

window.HubSessionPush.openReply = async function openReply({target,replyId,replyUntil}) {
  const push=window.HubSessionPush;
  const id=/^term:(\d{1,16})$/.exec(target)?.[1];
  if (!id || !/^[a-f0-9]{64}$/.test(replyId) || !Number.isSafeInteger(replyUntil) || window.HUB_RELAY_READONLY) return;
  if (replyUntil<=Date.now()) return toast(push.error(Error('reply-expired')));
  if (document.querySelector('[data-push=compose]')) return;
  let device;
  try { device=await push.load(); } catch (e) { return toast(push.error(e)); }
  const until=Math.min(replyUntil,device.access.replyUntil);
  const current=()=>!window.HUB_RELAY_READONLY && state.sel.kind==='term' && String(state.sel.id)===id && terminalExists(id);
  if (!push.enabled() || !device.access.replySupported || !(until>Date.now())) return toast(push.error(Error('reply-denied')));
  if (!current() || document.querySelector('[data-push=compose]')) return;
  const drawer=openDrawer({title:'알림에 답장',width:420,focus:true,bodyHTML:
    `<section class="ops-stack push-device">
      <strong data-push="session"></strong>
      <textarea rows="5" maxlength="1000" data-push="compose" aria-label="답장 내용" placeholder="답장 내용 (최대 1,000자)"></textarea>
      <div role="status" aria-live="polite"></div>
      <button type="button" class="primary" data-push="send" disabled>답장 확인</button>
    </section>`});
  const input=$('textarea',drawer),send=$('[data-push=send]',drawer),status=$('[role=status]',drawer);
  const label=$('[data-push=session]',drawer);
  label.textContent=termLabel(state.terms.find(t=>String(t.id)===id))+' · t:'+id;
  status.textContent=new Date(until).toLocaleTimeString()+'까지 한 번만 보낼 수 있습니다. 전송 전에 받는 세션과 내용을 확인하세요.';
  const finish=message=>{input.readOnly=true;send.disabled=true;status.textContent=message;};
  const expire=()=>finish(push.error(Error('reply-expired')));
  const timer=setTimeout(expire,until-Date.now()+10);
  drawer.addEventListener('close',()=>clearTimeout(timer));
  input.oninput=()=>{send.disabled=input.readOnly || !input.value.trim();};
  input.focus();
  send.onclick=async()=>{
    if (send.disabled || !current() || Date.now()>=until) return expire();
    const text=input.value.trim();
    if (text.split('\n').some(line=>/^[!/@]/.test(line.trim()))) {
      status.textContent=push.error(Error('reply-text'));
      return input.focus();
    }
    send.disabled=true;
    const ok=await confirmHubAction({title:'이 세션에 답장을 보낼까요?',target:label.textContent,detail:text,action:'답장 보내기'});
    if (!drawer.isConnected) return;
    if (!current() || Date.now()>=until) return expire();
    if (!ok) { send.disabled=false; return input.focus(); }
    clearTimeout(timer);
    finish('전송 중…');
    try {
      await device.reply({target,replyId,text,until});
      input.value='';
      finish('답장을 보냈습니다.');
    } catch (e) {
      finish(push.error(e.message?.startsWith('reply-')?e:Error('reply-check')));
    }
  };
};
