import {versionMenu} from './office-versions.js';
async function hash(bytes){
  const data=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');
}

let storage;
function database(){
  return storage??=new Promise((resolve,reject)=>{
    const open=indexedDB.open('hub-office-history',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('versions');
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
}
export async function historyFor(scope,bytes){
  const [db,id,base]=await Promise.all([database(),hash(new TextEncoder().encode(scope)),hash(bytes)]);
  function access(transform){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('versions',transform?'readwrite':'readonly');
      const store=tx.objectStore('versions');
      const read=store.get(id);
      let rows;
      read.onsuccess=()=>{
        rows=read.result||[];
        if(transform){
          rows=transform(rows);
          if(rows.length)store.put(rows,id);
          else store.delete(id);
        }
      };
      tx.oncomplete=()=>resolve(rows);
      tx.onabort=()=>reject(tx.error);
    });
  }
  const api={
    list:()=>access(),
    draft:(await access()).find(v=>v.type==='임시본'&&v.base===base),
    discard:()=>access(rows=>rows.filter(v=>v.base!==base||v.type!=='임시본')),
    clear:()=>access(()=>[]),
    save(blob,type){
      const item={blob,type,base,time:Date.now()};
      return access(rows=>{
        const keep=rows.filter(v=>v.type!=='임시본'||v.base!==base||type==='원본 백업');
        return [item,...keep].slice(0,6);
      });
    },
    menu:options=>versionMenu({...options,history:api}),
    async replace(handle,blob){
      const current=()=>handle.getFile().then(f=>f.arrayBuffer());
      const original=await current();
      if(await hash(original)!==base)throw Error('conflict');
      await api.save(new Blob([original]),'원본 백업');
      const writer=await handle.createWritable();
      try{
        await writer.write(blob);
        if(await hash(await current())!==base)throw Error('conflict');
        await writer.close();
      }catch(e){await writer.abort().catch(()=>{});throw e}
    }
  };
  return api;
}
