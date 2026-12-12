'use strict';

// Derive stable source locations without storing page text, URLs or stack traces.
function source(url,site,line,column) {
  try {
    const file=new URL(url);
    if(file.origin!==site.origin || !Number.isInteger(line) || line<1) return '';
    const name=file.pathname.split('/').pop();
    const label=/^[\w.-]{1,90}\.(?:html?|m?js|css)$/i.test(name)?name:'페이지';
    return ' · '+label+':'+line+(column>0 ? ':'+column:'');
  } catch {return '';}
}
function observeErrors(page,site,log) {
  // Switching viewports can abort the previous page's fetch after a 200 response.
  let current=new WeakSet();
  page.on('request',req=>current.add(req));
  page.on('pageerror',err=>{
    const kind=/^(Type|Reference|Range|Syntax|URI|Eval)Error$/.test(err.name)?err.name:'Error';
    const match=String(err.stack||'').split('\n').slice(1).join('\n').match(/(https?:\/\/[^\s)]+):(\d+):(\d+)/);
    log('스크립트 오류 · '+kind+(match?source(match[1],site,+match[2],+match[3]):''));
  });
  page.on('console',msg=>{
    if(msg.type()!=='error') return;
    const {url,lineNumber,columnNumber}=msg.location();
    log('콘솔 오류'+source(url,site,lineNumber+1,columnNumber+1));
  });
  page.on('response',r=>{
    if(!current.has(r.request()))return;
    if(site.dynamic && r.status()===500){
      const fault=r.headers()['x-hub-preview-error'];
      if(/^(?:(?:Type|Reference|Range|Syntax|URI|Eval)?Error)(?::\d+:\d+)?$/.test(fault)){
        const [name,...location]=fault.split(':');
        log('Node 오류 · '+name+(location.length?' · '+site.entry+':'+location.join(':'):''));
      }
    }
    if(r.status()>=400) log('HTTP '+r.status()+' · '+r.request().resourceType()+source(r.url(),site,1).replace(/:1$/,''));
  });
  page.on('requestfailed',req=>{
    if(current.has(req) && new URL(req.url()).origin===site.origin) log('요청 실패 · '+req.resourceType());
  });
  return ()=>{current=new WeakSet();};
}
async function explain(page,action,error) {
  if(error.message==='테스트할 수 없는 항목입니다.')return '보호된 입력칸';
  try {
    const target=page.locator(action.selector);
    const count=await target.count();
    if(!count)return '요소 없음';
    if(count>1)return '같은 선택자에 '+count+'개 요소';
    if(!await target.isVisible())return '숨겨진 요소';
    if(!await target.isEnabled())return '비활성 요소';
    if(action.type==='fill')return '입력 불가';
  } catch {return '선택자 또는 페이지 상태 확인 필요';}
  return error.name==='TimeoutError'?'동작 시간 초과':'페이지 상태 확인 필요';
}
module.exports={observeErrors,explain};
