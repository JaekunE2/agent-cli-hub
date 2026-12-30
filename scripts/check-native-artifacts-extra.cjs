'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-artifacts-extra-'));
const key=crypto.randomUUID();
const sid='00000000-1111-2222-3333-000000000099';
const save=(rel,data)=>{
  const file=path.join(cwd,rel);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,typeof data==='string'?data:JSON.stringify(data));
  return file;
};
async function run(){
  save('.token',key);
  const root=path.join(cwd,'output');
  const note=save('output/report.md','hello artifact');
  const unlisted=save('output/unlisted.md','not linked');
  const meta=JSON.stringify({type:'session_meta',payload:{source:'cli',cwd:root}})+'\n';
  const msg=(text,role='assistant')=>JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n';
  save(`.codex/sessions/2026/12/01/rollout-test-${sid}.jsonl`,
    meta+msg('please link report','user')+msg(`[report](${pathToFileURL(note).href})`));
  const h=await require('./native-server-fixture.cjs')(cwd,key,null,null,true);
  try{
    const baseHeaders={'x-token':key,'content-type':'application/json'};
    const openNative=(body,extraHeaders={})=>h.api('artifacts/open-native',{
      method:'POST',headers:{...baseHeaders,...extraHeaders},body:JSON.stringify(body)
    });
    const listItems=async()=>{
      const res=await h.api('artifacts?session='+sid,{headers:{'x-token':key}});
      a.equal(res.status,200);
      return (await res.json()).items;
    };

    const initial=await listItems();
    const initialItem=initial.find(it=>it.path.toLowerCase()===note.toLowerCase());
    a.ok(initialItem,'expected linked report.md in artifacts list');
    a.equal(initialItem.source,'auto');

    a.equal((await openNative({session:sid,path:unlisted,dryRun:true})).status,403);
    a.equal((await openNative({session:sid,path:note,dryRun:true},{'x-real-ip':'192.0.2.1'})).status,403);

    const opened=await openNative({session:sid,path:note,dryRun:true});
    a.equal(opened.status,200);
    const openBody=await opened.json();
    a.equal(openBody.ok,true);
    a.equal(openBody.path.toLowerCase(),note.toLowerCase());

    const dl=await h.api('artifact-file?session='+sid+'&path='+encodeURIComponent(note)+'&dl=1',{headers:{'x-token':key}});
    a.equal(dl.status,200);
    a.match(dl.headers.get('content-disposition')||'',/^attachment/);
    a.equal(await dl.text(),'hello artifact');

    const after=await listItems();
    const afterItem=after.find(it=>it.path.toLowerCase()===note.toLowerCase());
    a.ok(afterItem,'expected report.md still in artifacts list after download');
    a.equal(afterItem.source,'pinned');
    console.log('PASS open-native (auth/remote/unlisted/dryRun) and dl=1 attachment auto-pin');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
