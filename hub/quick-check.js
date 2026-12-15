'use strict';
const {randomBytes}=require('node:crypto');

// Prove that the public hostname routes to this gate, without sending credentials.
async function probe(url,marker,signal){
  try{
    const response=await fetch(url+'/',{
      redirect:'manual',cache:'no-store',
      signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])
    });
    const matched=response.headers.get('x-hub-gate')===marker;
    const html=matched&&response.ok?await response.text():'';
    if(!response.bodyUsed)await response.body?.cancel();
    if(html.includes('action="/unlock"'))return '';
    return response.ok?'인증 화면 확인 실패':'HTTP '+response.status;
  }catch(e){
    return ['ENOTFOUND','EAI_AGAIN'].includes(e.cause?.code)?'DNS 조회 실패':'외부 응답 없음';
  }
}

module.exports=function check(s,ready,failed,request=probe){
  const controller=new AbortController();
  s.marker=randomBytes(16).toString('hex');
  s.checking='외부 접속 확인 중…';
  let timer;
  s.cancelCheck=()=>{
    clearTimeout(timer);
    controller.abort();
  };
  async function verify(attempt){
    const error=await request(s.url,s.marker,controller.signal);
    if(controller.signal.aborted)return;
    if(!error){
      s.checking='';
      s.marker='';
      return ready();
    }
    // The public DNS record may appear minutes after connector registration.
    // Keep this hostname instead of resetting propagation by requesting another.
    if(attempt>=12&&error!=='DNS 조회 실패'&&error!=='외부 응답 없음'&&!/^HTTP 5/.test(error))
      return failed('Cloudflare '+error+' · 인증 화면을 확인하지 못했습니다. 재연결하세요.');
    const seconds=attempt<12?10:attempt<28?30:60;
    if(attempt>=28&&s.minutes)return failed('10분 동안 외부 접속을 확인하지 못했습니다. 재연결하세요.');
    const phase=error==='DNS 조회 실패'?'DNS 반영 대기 중':error;
    s.checking=phase+' · '+seconds+'초 간격으로 자동 확인 중';
    timer=setTimeout(()=>verify(attempt+1),seconds*1000);
  }
  void verify(0);
};
