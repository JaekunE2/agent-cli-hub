'use strict';
const hubPath = self.registration?.scope ? new URL(self.registration.scope).pathname : '/';
const validTarget = value => typeof value==='string' &&
  /^(?:term:\d{1,16}|structured:chat-[a-f0-9-]{36}|gemini:gemini-[a-f0-9-]{36}|recent:[\w.-]{1,200})$/.test(value);
const canReply = data => /^term:\d{1,16}$/.test(data?.target) && typeof data.replyId==='string' &&
  /^[a-f0-9]{64}$/.test(data.replyId) && Number.isSafeInteger(data.replyUntil) && data.replyUntil>Date.now();
async function hubWindows() {
  const all = await self.clients.matchAll({type:'window',includeUncontrolled:true});
  return all.filter(c => {
    const u = new URL(c.url);
    return u.origin===self.location.origin && u.pathname===hubPath && c.frameType!=='nested';
  });
}

self.addEventListener('push', e => {
  let data;
  try { data=e.data.json(); } catch {}
  const target=validTarget(data?.target) ? data.target : '';
  const bodies={
    test:'이 기기에서 세션 알림을 받을 수 있습니다.',
    done:'작업 완료', waiting:'입력이나 승인이 필요합니다.',
    failed:'작업이 실패했습니다.', stopped:'작업이 중단됐습니다.', exited:'터미널이 종료됐습니다.',
  };
  const agents={codex:'Codex',claude:'Claude',agy:'AGY',gemini:'Gemini',cursor:'Cursor',local:'Local LLM'};
  const agent=Object.hasOwn(agents,data?.agent) ? agents[data.agent] : '';
  const name=target && typeof data.title==='string' && data.title.trim();
  const ref=target && target.split(':')[1].replace(/^(?:chat|gemini)-/,'');
  const title=name || [agent || 'Agent CLI Hub',ref && (target.startsWith('term:')?'#'+ref:ref.slice(0,8))].filter(Boolean).join(' · ');
  const status=Object.hasOwn(bodies,data?.status) ? bodies[data.status] : '세션을 확인하세요.';
  const body=name && agent ? agent+' · '+status : status;
  const options={body,icon:hubPath+'icon-192.png',tag:'hub-'+(hubPath==='/'?'':hubPath)+(target||'test'),renotify:true,data:{target}};
  if (target && data.status==='done' && canReply(data)) {
    options.actions=[{action:'reply',title:'답장 작성'}];
    options.data={target,replyId:data.replyId,replyUntil:data.replyUntil};
  }
  e.waitUntil(self.registration.showNotification(title,options));
});

self.addEventListener('notificationclick', e => {
  const {target,url}=e.notification.data||{};
  e.notification.close();
  e.waitUntil((async()=>{
    const hits=await hubWindows();
    const hit=hits.find(c=>c.focused) || hits[0];
    if (validTarget(target)) {
      const message={type:'hub-push-open',target};
      if (e.action==='reply' && canReply(e.notification.data)) {
        message.replyId=e.notification.data.replyId;
        message.replyUntil=e.notification.data.replyUntil;
      }
      if (hit) {
        await hit.focus();
        hit.postMessage(message);
        return;
      }
      const opened=await self.clients.openWindow(hubPath+'#'+target+':chat');
      if (message.replyId && opened && new URL(opened.url).origin===self.location.origin &&
          new URL(opened.url).pathname===hubPath) opened.postMessage(message);
      return opened;
    }
    if (hit) await hit.focus();
    if (hit && !url) return;
    const old=new URL(url||hubPath,self.location.origin);
    const safe=old.origin===self.location.origin && old.pathname===hubPath ? old.href : hubPath;
    return hit ? hit.navigate(safe) : self.clients.openWindow(safe);
  })());
});
