'use strict';
window.HubSessionPush.error = error => {
  switch (error.message) {
    case 'permission': return '알림을 켜려면 알림 권한을 허용하세요.';
    case 'limit': return '등록 기기가 가득 찼습니다. 사용하지 않는 기기에서 알림을 끄세요.';
    case 'wait': return '5초 후 다시 보내세요.';
    case 'subscription':
    case 'unsupported': return '이 브라우저의 푸시 서비스를 사용할 수 없습니다.';
    case 'expired':
    case 'key': return '기기 연결이 만료됐습니다. 다시 연결하세요.';
    case 'delivery': return '푸시 서비스로 보내지 못했습니다. Hub PC의 인터넷 연결을 확인하세요.';
    case 'worker': return '앱을 새로고침한 후 다시 시도하세요.';
  }
  if (error.status===401) return 'Hub에 다시 연결한 후 시도하세요.';
  if (error.name==='NotAllowedError') return '브라우저에서 알림 권한을 확인하세요.';
  return '알림 설정을 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.';
};
