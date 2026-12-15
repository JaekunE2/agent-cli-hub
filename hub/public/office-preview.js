'use strict';
window.openOfficeSheet = async function(host,url,it) {
  const frame=document.createElement('iframe');
  frame.className='pv-frame';
  frame.dataset.office='';
  frame.title='Univer · '+it.name;
  frame.style.cssText='width:100%;height:72vh;border:0';
  frame.sandbox='allow-scripts allow-downloads';
  frame.referrerPolicy='no-referrer';
  const problem=document.createElement('p');
  problem.className='empty';
  problem.textContent='표를 불러오는 중…';
  host.replaceChildren(problem);
  try {
    const res=await fetch(url);
    if(!res.ok)throw Error();
    const max=5*1024*1024;
    if(Number(res.headers.get('content-length'))>max)throw RangeError();
    const bytes=await res.arrayBuffer();
    if(bytes.byteLength>max)throw RangeError();
    if(problem.parentNode!==host)return;
    frame.srcdoc=`<!doctype html><html lang="ko"><head>
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${location.origin}; style-src 'unsafe-inline' ${location.origin}; img-src data: blob:; font-src data:">
      <link rel="stylesheet" href="/office.css">
      <style>body{margin:0;display:flex;flex-direction:column;height:100vh;font:14px system-ui;background:Canvas;color:CanvasText}
      header{display:flex;align-items:center;gap:12px;padding:12px;flex-wrap:wrap}output{flex:1}button{padding:8px 12px;cursor:pointer}#sheet{flex:1;min-height:0}</style></head>
      <body><header><b>Univer</b><output>편집기 준비 중…</output><button disabled>사본 저장</button></header>
      <div id="sheet"></div><script src="/office-editor.js"><\/script></body></html>`;
    const ready=event=>{
      if(event.source!==frame.contentWindow || event.data!=='univer-ready')return;
      clearTimeout(timer);
      window.removeEventListener('message',ready);
      if(frame.parentNode===host)
        event.source.postMessage({bytes,name:it.name||'sheet',ext:it.ext.toLowerCase()},'*',[bytes]);
    };
    const timer=setTimeout(()=>{
      window.removeEventListener('message',ready);
      problem.textContent='편집기를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.';
      if(frame.parentNode===host)frame.replaceWith(problem);
    },60000);
    window.addEventListener('message',ready);
    host.replaceChildren(frame);
  } catch(e) {
    problem.textContent=e instanceof RangeError?'5 MB 이하의 파일만 편집할 수 있습니다.':'표를 읽지 못했습니다. 원본 파일을 확인하세요.';
  }
};
