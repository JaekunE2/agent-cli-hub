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
    case 'reply-denied': return '이 기기에 답장 권한이 없습니다. 알림 설정을 확인하세요.';
    case 'reply-expired': return '답장 시간이 지났거나 세션이 변경됐습니다. 대화를 확인하세요.';
    case 'reply-text': return '명령어 없이 1,000자 이내의 답장을 작성하세요.';
    case 'reply-check': return '전송 여부를 확인할 수 없습니다. 대화에서 확인하세요.';
    case 'worker': return '앱을 새로고침한 후 다시 시도하세요.';
  }
  if (error.status===401) return 'Hub에 다시 연결한 후 시도하세요.';
  if (error.name==='NotAllowedError') return '브라우저에서 알림 권한을 확인하세요.';
  return '알림 설정을 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.';
};
