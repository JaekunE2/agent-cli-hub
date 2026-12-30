// Only the trusted wrapper talks to Hub. The local HTML app runs without storage or network access.
(async () => {
  const frame=document.querySelector('iframe[sandbox][data-content]');
  if(!frame)return;
  const base=location.pathname.split('/view/')[0]+'/bridge/';
  const active=new Map();
  function client(tags) {
    const signal=msg=>parent.postMessage(msg,'*');
    window.HL={llmModels:()=>tags,llmCancel:id=>signal({id,cancel:true}),
      llmReq:(id,method,path,body)=>signal({id,method,path,body})};
    addEventListener('message',e=>{
      if(e.source!==parent)return;
      const {fn,id,value}=e.data||{};
      if(fn==='chunk'||fn==='done')window.LLM?.[fn]?.(id,value);
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)window.LLM?.resume?.()});
  }
  const send=(fn,id,value)=>frame.contentWindow?.postMessage({fn,id,value},'*');
  addEventListener('message',async e=>{
    if(e.source!==frame.contentWindow||e.origin!=='null')return;
    const {id,method,path,body,cancel}=e.data||{};
    if(!['number','string'].includes(typeof id))return;
    if(cancel)return active.get(id)?.abort();
    if(active.has(id)||active.size>=4||method!=='POST'||!['/api/chat','/api/generate'].includes(path))
      return send('done',id,'요청을 확인하세요.');
    const ctl=new AbortController();
    active.set(id,ctl);
    try{
      const r=await fetch(base+path.slice(5),{method,body,headers:{'content-type':'application/json'},signal:ctl.signal});
      if(!r.ok)throw Error();
      const reader=r.body.pipeThrough(new TextDecoderStream()).getReader();
      let line='';
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        const parts=(line+value).split('\n');line=parts.pop();
        for(const s of parts)if(s.trim())send('chunk',id,s.trim());
      }
      if(line.trim())send('chunk',id,line);
      send('done',id,null);
    }catch(e){send('done',id,ctl.signal.aborted?null:'모델 연결을 확인하세요.')}
    finally{active.delete(id)}
  });
  const fallback='{"models":[]}';
  const tags=await fetch(base+'tags').then(r=>r.ok?r.text():fallback).catch(()=>fallback);
  const safe=JSON.stringify(tags).replace(/</g,'\\u003c');
  const page=new TextDecoder().decode(Uint8Array.from(atob(frame.dataset.content),c=>c.charCodeAt(0)));
  frame.removeAttribute('data-content');
  frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; form-action \'none\'; base-uri \'none\'">'+
    '<script>('+client+')('+safe+')</script>'+page;
})();
