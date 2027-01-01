'use strict';
window.HubSessionPush = (() => {
  const path = '/api/plugins/mobile-web/push';
  const flag = 'ach-session-push' + hubRelayPrefix;
  const opted = () => { try { return localStorage.getItem(flag)==='1'; } catch { return false; } };
  const remember = on => { try { localStorage.setItem(flag,on?'1':'0'); } catch {} };
  const call = (action,subscription,publicKey,fields) => api(path,{
    method:'POST',body:{action,subscription,publicKey,...fields},requireOk:true,signal:AbortSignal.timeout(12000),
  });
  const locked = fn => navigator.locks ? navigator.locks.request(flag,fn) : fn();
  let active=false, revision=0;
  const enabled = () => active && window.Notification?.permission==='granted';
  async function load(refresh=false) {
    const rev=++revision;
    const signal=AbortSignal.timeout(9000);
    const [reg,{publicKey}]=await Promise.all([
      hubPushWorker(signal),
      api(path,{requireOk:true,signal}),
    ]);
    const manager=reg.pushManager;
    if (!manager || !publicKey) throw Error('unsupported');
    const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const stale=sub=>{
      const linked=sub?.options?.applicationServerKey;
      return linked && String(new Uint8Array(linked))!==String(key);
    };
    let access={};
    await locked(async()=>{
      const sub=await manager.getSubscription();
      if (rev!==revision) return;
      if (sub && !stale(sub) && Notification.permission==='granted') {
        access=await call(refresh && opted()?'subscribe':'status',sub,publicKey);
      }
      if (rev===revision) active=!!access.enabled;
    });
    async function enable() {
      if (Notification.permission!=='granted' && await Notification.requestPermission()!=='granted') throw Error('permission');
      return locked(async()=>{
        let sub=await manager.getSubscription();
        if (stale(sub)) { await sub.unsubscribe(); sub=null; }
        const created=!sub;
        sub ||= await manager.subscribe({userVisibleOnly:true,applicationServerKey:key});
        try { access=await call('subscribe',sub,publicKey); }
        catch (error) {
          if (created) await sub.unsubscribe().catch(()=>{});
          throw error;
        }
        ++revision;
        active=true;
        remember(true);
      });
    }
    const action=name=>locked(async()=>{
      const sub=await manager.getSubscription();
      try {
        if (sub) await call(name,sub);
        if (name==='test' && sub) return;
      } catch (error) {
        if (error.status!==410) throw error;
      }
      ++revision;
      active=false;
      remember(false);
      if (sub) await sub.unsubscribe().catch(()=>{});
      if (name==='test') throw Object.assign(Error('expired'),{status:410});
    });
    const replies=(action,fields)=>locked(async()=>{
      const sub=await manager.getSubscription();
      if (!sub || stale(sub) || !enabled() || !access.replySupported || window.HUB_RELAY_READONLY)
        throw Error('reply-denied');
      if (action==='reply' && !(Math.min(fields.until,access.replyUntil)>Date.now())) throw Error('reply-expired');
      const {until,...body}=fields || {};
      const result=await call(action,sub,undefined,body);
      if (action!=='reply') access.replyUntil=result.replyUntil;
      else if (result.accepted!==true) throw Error('reply-check');
    });
    return {enable,disable:()=>action('unsubscribe'),test:()=>action('test'),repair:!active && opted(),
      get access(){return access;},
      allow:()=>replies('allow-replies',{confirmed:true}),revoke:()=>replies('revoke-replies'),
      reply:fields=>replies('reply',{...fields,confirmed:true})};
  }
  const push={enabled,load};
  watchHubPush(flag,push,opted,()=>{ ++revision; active=false; });
  return push;
})();
