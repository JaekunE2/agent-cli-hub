'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const tmp=fs.realpathSync.native(require('node:os').tmpdir());
const root=fs.mkdtempSync(path.join(tmp,'hub-memory-'));
const key=randomUUID(),sessionId=randomUUID();
async function run(){
  const exe=process.argv[2];
  if(exe){
    const bin=path.resolve(exe);
    a.equal(path.basename(bin).toLowerCase(),'hub-server.exe');
    a.ok(fs.lstatSync(bin).isFile());
    require('./native-check-assets.cjs')().bin=path.dirname(bin);
  }
  const cwd=path.join(root,'내 프로젝트');
  for(const dir of ['data','vault','backup',cwd.slice(root.length+1)])fs.mkdirSync(path.join(root,dir));
  fs.writeFileSync(path.join(root,'.token'),key);
  fs.writeFileSync(path.join(root,'session-groups.json'),JSON.stringify({
    groups:[{id:'team1',name:'개발팀'}],assignments:{['sid:'+sessionId]:'team1'}
  }));
  Object.assign(process.env,{APPDATA:root,LOCALAPPDATA:root,CCD_NATIVE_RELAY:'0'});
  const host=await require('./native-server-fixture.cjs')(root,key,null,null,true);
  try{
    const post=async(body,status=200,extra={})=>{
      const response=await host.api('project-memory',{method:'POST',
        headers:{'x-token':key,'content-type':'application/json',...extra},body:JSON.stringify({cwd,...body})});
      const data=await response.json();
      a.equal(response.status,status,body.action+' '+String(data.error||''));
      return data;
    };
    const ctx={post,root,cwd,key,sessionId,host};
    await require('./native-project-memory-store.cjs')(ctx);
    await require('./native-project-memory-rebuild.cjs')(ctx);
    await require('./native-project-memory-wiki.cjs')(ctx);
    await require('./native-project-memory-original.cjs')(ctx);
    await require('./native-project-memory-recovery.cjs')(ctx);
    await require('./native-project-memory-external.cjs')(ctx);
    console.log('PASS project memory storage, isolation, wiki, relocation, history, original, recovery, jobs');
  }finally{await host.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  if(fs.realpathSync.native(root)===root&&path.dirname(root)===tmp&&path.basename(root).startsWith('hub-memory-')){
    fs.rmSync(root,{recursive:true,force:true});
  }
});
