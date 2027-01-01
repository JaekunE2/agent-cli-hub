(() => {
  const storage=localStorage;
  const bytes=s=>new TextEncoder().encode(s);
  const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',s)),x=>x.toString(16).padStart(2,'0')).join('');
  const encode=b=>{
    let s='';
    for(const x of b)s+=String.fromCharCode(x);
    return btoa(s);
  };
  async function sync(k){
    const id=k.slice(10),name='ach-mini:'+id;
    const prior=storage.getItem(k);
    if(!prior)return;
    const pair=JSON.parse(prior);
    const report=(message,ok=false)=>storage.setItem('mini-sync-result',JSON.stringify({id,join:pair.join,message,ok,at:Date.now()}));
    try{
      const raw=storage.getItem(name);
      if(!raw&&!pair.join)return;
      const n=JSON.parse(raw)||{id,tone:'cream',opacity:100};
      const data=bytes(JSON.stringify({title:n.title,body:n.body}));
      const hash=await digest(data);
      const keyBytes=Uint8Array.from(pair.key.match(/../g),x=>parseInt(x,16));
      const key=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt','decrypt']);
      const body={id:await digest(keyBytes),version:pair.version};
      const push=!pair.join&&hash!==pair.hash;
      if(push){
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
        body.data=encode([...iv,...new Uint8Array(cipher)]);
      }
      const r=await api('/api/mini-note',{method:'POST',body,requireOk:true});
      if(r.conflict)return report('동시 수정됨 · 키를 복사하고 연결 해제 후 다시 연결하면 양쪽 메모를 비교할 수 있습니다.');
      if(storage.getItem(k)!==prior||storage.getItem(name)!==raw)return;
      if(pair.join&&!r.data){
        storage.removeItem(k);return report('연결 키를 확인한 뒤 다시 시도하세요.');
      }
      let next=hash;
      if(r.data){
        const encrypted=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:encrypted.slice(0,12)},key,encrypted.slice(12));
        const remote=JSON.parse(new TextDecoder().decode(plain));
        if(typeof remote.title!=='string'||typeof remote.body!=='string')throw Error();
        next=await digest(plain);
        if(storage.getItem(k)!==prior||storage.getItem(name)!==raw)return;
        storage.setItem(name,JSON.stringify({...n,title:remote.title,body:remote.body,updated:Date.now()}));
      }
      storage.setItem(k,JSON.stringify({key:pair.key,hash:next,version:r.version}));
      report('동기화됨',true);
    }catch{report('동기화 대기 중 · 연결을 확인하세요.')}
  }
  async function run(){
    try{
      for(const k of Object.keys(storage)){
        if(k.startsWith('mini-pair:')&&crypto.subtle)await sync(k);
        if(!k.startsWith('ach-mini:'))continue;
        const n=JSON.parse(storage.getItem(k));
        if(!n?.alarm||!(Date.parse(n.alarm)<=Date.now()))continue;
        const key='mini-alert:'+n.id;
        if(storage.getItem(key)===n.alarm)continue;
        storage.setItem(key,n.alarm);
        const text='메모 알림 · '+(n.title||'제목 없는 메모');
        window.showToast(text,12000);
        if(!await notifyAttention(text)&&window.Notification?.permission==='granted')
          new Notification('미니 허브',{body:text});
      }
    }finally{setTimeout(run,6000)}
  }
  run();
})();
