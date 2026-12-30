'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const inspect=require('./installed-library.cjs');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-library-'));
const key=require('node:crypto').randomUUID();
const headers={'x-token':key};
async function run(){
  const vault=path.join(root,'Test Vault');
  fs.mkdirSync(path.join(vault,'.obsidian'),{recursive:true});
  fs.mkdirSync(path.join(root,'obsidian'));
  fs.writeFileSync(path.join(root,'obsidian/obsidian.json'),JSON.stringify({vaults:{test:{path:vault}}}));
  fs.writeFileSync(path.join(root,'.token'),key);
  Object.assign(process.env,{APPDATA:root,LOCALAPPDATA:root,CCD_NATIVE_RELAY:'1'});
  const server=await require('./native-server-fixture.cjs')(root,key,null,null,true);
  try{
    const get=(url,opts)=>server.api(url.slice(5),opts);
    await inspect(get,headers,root,'ko');
    await inspect(get,headers,root,'en');
    const post=(body,extra)=>get('/api/shared-library',{method:'POST',headers:{...headers,...extra,'content-type':'application/json'},body:JSON.stringify(body)});
    const read=async b=>(await post(b)).json();
    const list=await read({action:'list'}),binding=list.binding;
    a.equal((await read({action:'list',since:list.version})).unchanged,true);
    a.ok(!(await (await post({action:'list'},{'x-real-ip':'192.0.2.3'})).json()).root);
    const {id,revision,text}=list.pages.find(p=>p.id==='hub-check.md');
    const requests=['one','two'].map(text=>post({action:'save',binding,id,revision,text}));
    a.deepEqual((await Promise.all(requests)).map(r=>r.status).sort(),[200,400]);
    const {versions}=await read({action:'history',binding,id});
    a.equal((await read({action:'history',binding,id,version:versions[0]})).text,text);
    for(const data of [{title:'../bad',text:'x'},{title:'bad',text:key}]){
      a.equal((await post({action:'save',binding,...data})).status,400);
    }
    a.equal((await post({action:'bind',binding,parent:vault})).status,200);
    a.equal((await post({action:'save',binding,title:'stale',text:'x'})).status,400);
    const linked=await read({action:'list'});
    a.ok(linked.obsidian);
    a.deepEqual(linked.pages,[]);
    console.log('PASS library revisions, history, stale binding, redaction and Obsidian');
  }finally{await server.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
