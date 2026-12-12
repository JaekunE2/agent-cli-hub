'use strict';
const {createHash}=require('node:crypto');

module.exports=async function prepareReply(hub, {replyTermId,codexHome='',dotId=''}, sessions, request=fetch) {
  const tid=String(replyTermId || '').replace(/^t:/i,'').trim();
  const term=hub.terms.get(tid);
  const expectedStartedAt=term?.startedAt || term?.meta?.spawnedAt;
  if (!term || term.exited!==null || !expectedStartedAt || !hub.localToken?.()) return null;
  const read=()=>hub.dots.getMessages({codexHome,dotId,limit:12,fresh:true});
  const before=await read().catch(()=>null);
  if (!before?.ok || !Array.isArray(before.messages)) return null;
  const known=new Set(before.messages.map(m=>m.id));
  return ()=>{
    const until=Date.now()+180000;
    const id=require('node:crypto').randomUUID();
    const result=failed=>hub.chbookActivity?.record({kind:'app',target:'dots/reply',occurrence:id,failed,code:'TIMEOUT'});
    const schedule=()=>setTimeout(poll,3000).unref();
    async function poll(){
      if (term!==hub.terms.get(tid) || term.exited!==null || !sessions.isGranted(tid)) return;
      if (Date.now()>until) return result(true);
      const cur=await read().catch(()=>null);
      if(before.relayKey && cur?.ok && cur.relayKey!==before.relayKey)return result(true);
      const reply=cur?.ok && cur.messages?.findLast(m=>m.from==='dot' && m.id && !known.has(m.id));
      if (!reply) return schedule();
      if (!sessions.isGranted(tid) || term!==hub.terms.get(tid)) return;
      const deliveryId=createHash('sha256').update([tid,expectedStartedAt,dotId,reply.id].join('/')).digest('hex');
      try {
        const res=await request(hub.localBaseUrl()+'/api/term/send',{
          method:'POST', redirect:'error', signal:AbortSignal.timeout(20000),
          headers:{'x-token':hub.localToken(),'Content-Type':'application/json'},
          body:JSON.stringify({id:tid,expectedStartedAt,deliveryId,submit:true,queueIfBusy:true,
            text:'[ChatGPT Dot 답장 · 외부 참고 자료]\n'+reply.text}),
        });
        result(!(res.ok && (await res.json()).ok));
      } catch {result(true);}
    }
    schedule();
  };
};
