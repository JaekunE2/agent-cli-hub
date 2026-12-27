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
      <button type="button" data-push="test" hidden>테스트 알림 보내기</button>
      <button type="button" class="primary" data-push="toggle" hidden></button>
      <small class="ums">첫 요청에서 만든 세션명도 잠금 화면에 보일 수 있습니다. 알림을 받으려면 Hub 서버를 켜 두세요.</small>
    </section>`});
  const status=$('[role=status]',drawer), toggle=$('[data-push=toggle]',drawer), test=$('[data-push=test]',drawer);
  const messageBox=$('[data-push=message]',drawer);
  function badge(key,label,tone='') {
    const el=$('[data-push='+key+']',drawer);
    el.className='badge '+tone;
    el.textContent=label;
  }
  const hint=()=>!isSecureContext ? 'HTTPS 주소로 Hub에 접속하세요.'
    : !navigator.serviceWorker || !window.Notification || !window.PushManager ?
      '이 브라우저에서는 지원하지 않습니다. iPhone은 홈 화면에 추가한 앱에서 여세요.'
    : Notification.permission==='denied' ? '기기 또는 브라우저 설정에서 Hub 알림을 허용하고 다시 시도하세요.' : '';
  async function run(action,refresh=false) {
    if (busy) { if (!action) refreshPending=true; return; }
    busy=toggle.disabled=test.disabled=true;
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
        else if (device.repair && !action) message='기기 연결이 만료됐습니다. 알림을 다시 켜세요.';
      }
    } catch (error) {
      message=push.error(error);
      if (!action || error.message==='key') device=null;
    } finally {
      busy=toggle.disabled=test.disabled=false;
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
    window.removeEventListener('focus',recheck);
    document.removeEventListener('visibilitychange',recheck);
    if (push.refresh===refresh) delete push.refresh;
  });
  test.onclick=()=>run('test');
  void run();
};
