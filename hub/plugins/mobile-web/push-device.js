'use strict';
window.HubSessionPush = (() => {
  const path = '/api/plugins/mobile-web/push';
  const flag = 'ach-session-push';
  const opted = () => { try { return localStorage.getItem(flag)==='1'; } catch { return false; } };
  const remember = on => { try { localStorage.setItem(flag,on?'1':'0'); } catch {} };
  const call = (action,subscription,publicKey) => api(path,{
    method:'POST',body:{action,subscription,publicKey},requireOk:true,signal:AbortSignal.timeout(12000),
  });
  let active = opted();
  const enabled = () => active && window.Notification?.permission==='granted';
  async function load(refresh=false) {
    const signal = AbortSignal.timeout(9000);
    const [reg,{publicKey}] = await Promise.all([
      Promise.race([navigator.serviceWorker.ready,new Promise((_,reject) =>
        signal.addEventListener('abort',()=>reject(Error('worker')),{once:true}))]),
      api(path,{requireOk:true,signal}),
    ]);
    if (!reg.pushManager || !publicKey) throw Error('unsupported');
    const key = Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    let sub = await reg.pushManager.getSubscription();
    const linked = sub?.options?.applicationServerKey;
    const stale = linked && String(new Uint8Array(linked))!==String(key);
    active = !!sub && !stale && Notification.permission==='granted' &&
      (await call(refresh && opted() ? 'subscribe':'status',sub,publicKey)).enabled;
    if (active) remember(true);
    async function enable() {
      const permission = Notification.permission==='granted' ? 'granted' : await Notification.requestPermission();
      if (permission!=='granted') throw Error('permission');
      if (stale && sub) { await sub.unsubscribe(); sub=null; }
      const created = !sub;
      sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      try { await call('subscribe',sub,publicKey); }
      catch (error) {
        if (created) { await sub.unsubscribe().catch(()=>{}); sub=null; }
        throw error;
      }
      active=true;
      remember(true);
    }
    async function disable() {
      if (sub) await call('unsubscribe',sub);
      remember(false);
      active=false;
      if (sub) await sub.unsubscribe().catch(()=>{});
      sub=null;
    }
    async function test() {
      try { await call('test',sub); }
      catch (error) {
        if (error.status===410) {
          active=false;
          remember(false);
          await sub.unsubscribe().catch(()=>{});
          sub=null;
        }
        throw error;
      }
    }
    return {enable,disable,test,repair:!active && opted()};
  }
  window.addEventListener('storage',e=>{ if (e.key===flag) active=opted(); });
  if (active && isSecureContext && navigator.serviceWorker && enabled() && !desktopInvoke)
    void load(true).catch(()=>{});
  return {enabled,load};
})();
