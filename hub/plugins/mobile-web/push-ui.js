'use strict';
window.HubSessionPush.open = function openPush() {
  const push=window.HubSessionPush;
  let device,busy=false;
  const drawer=openDrawer({title:'세션 푸시 알림',width:420,focus:true,
    bodyHTML:`<section class="ops-stack push-device">
      <strong>앱을 닫아도 알림 받기</strong>
      <div>일반 세션의 답변, 확인 요청, 실패와 중단을 이 기기로 알려드립니다. 알림을 누르면 해당 대화가 열립니다.</div>
      <div class="ops-row" role="status" aria-live="polite"></div>
      <button type="button" class="primary" data-push="toggle" hidden></button>
      <button type="button" data-push="test" hidden>테스트 알림 보내기</button>
      <small class="ums">첫 요청에서 만든 세션명도 잠금 화면에 보일 수 있습니다. 알림을 받으려면 Hub 서버를 켜 두세요.</small>
    </section>`});
  const status=$('[role=status]',drawer), toggle=$('[data-push=toggle]',drawer), test=$('[data-push=test]',drawer);
  const hint=()=>!isSecureContext ? 'HTTPS 주소로 Hub에 접속하세요.'
    : !navigator.serviceWorker || !window.Notification || !window.PushManager ?
      '이 브라우저에서는 지원하지 않습니다. iPhone은 홈 화면에 추가한 앱에서 여세요.'
    : Notification.permission==='denied' ? '기기 또는 브라우저 설정에서 Hub 알림을 허용하고 다시 시도하세요.' : '';
  async function run(action) {
    if (busy) return;
    busy=toggle.disabled=test.disabled=true;
    status.textContent=action==='test'?'테스트 알림 전송 중…':'알림 설정 확인 중…';
    let message='';
    try {
      if (!hint()) {
        if (!action) device=await push.load();
        else await device[action]();
        if (action==='test') message='푸시 서비스가 요청을 받았습니다. 기기 알림을 확인하세요.';
        else if (device.repair && !action) message='기기 연결이 만료됐습니다. 알림을 다시 켜세요.';
      }
    } catch (error) {
      message=push.error(error);
      if (error.status===410 || error.message==='key') device=null;
    } finally {
      busy=toggle.disabled=test.disabled=false;
      const on=push.enabled();
      status.textContent=hint() || message || (on?'이 기기에서 알림을 받습니다.':'이 기기의 알림이 꺼져 있습니다.');
      toggle.hidden=!!hint();
      toggle.textContent=!device?'다시 시도':on?'알림 끄기':'알림 켜기';
      test.hidden=!device || !on;
      toggle.classList.toggle('primary',!on);
      test.classList.toggle('primary',on);
    }
  }
  toggle.onclick=()=>run(!device?null:push.enabled()?'disable':'enable');
  test.onclick=()=>run('test');
  void run();
};
