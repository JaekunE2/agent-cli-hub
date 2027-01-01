'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
const start=require('../../scripts/native-server-fixture.cjs');
require('node:test')('managed resume uses the saved cwd without inheriting approval bypass',{skip:process.platform!=='win32'},async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-group-resume-'));
  let h;
  t.after(async()=>{
    await h?.stop(true);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
  });
  const key=require('node:crypto').randomUUID();
  const {source,shared,desk:[sid],other}=require('./session-group-folders-fixture.cjs').seed(dir);
  fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(dir+'/codex.cmd','@exit /b 0\r\n');
  fs.mkdirSync(dir+'/data',{recursive:true});
  const {PATH,CCD_NATIVE_RELAY}=process.env;
  try{
    process.env.PATH=dir;
    process.env.CCD_NATIVE_RELAY='0';
    h=await start(dir,key,null,null,'side');
  }finally{
    process.env.PATH=PATH;
    if(CCD_NATIVE_RELAY==null)delete process.env.CCD_NATIVE_RELAY;
    else process.env.CCD_NATIVE_RELAY=CCD_NATIVE_RELAY;
  }
  async function call(route,method='GET',b,status=200){
    const r=await h.api(route,{method,headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(b)});
    const v=await r.json();
    a.equal(r.status,status,v.code||route);
    return v;
  }
  async function finished(id){
    for(let n=0;n<100;n++){
      const t=(await call('overview')).terms.find(t=>t.id===id);
      if(t?.exited!=null)return;
      await delay(60);
    }
    a.fail('fixture did not exit');
  }
  const resume=(args,status)=>call('term/new','POST',{kind:'codex',resume:sid,cwd:source,recoverMissingSource:true,...args},status);
  const prior=await resume({skipPermissions:true});
  a.equal(prior.skipPermissions,true);
  await finished(prior.id);
  const route='session-groups/desk/folders', {revision}=await call(route);
  const result=await call(route,'PUT',{primaryCwd:shared,applyToSessions:true,revision});
  a.equal(result.changed,2);
  fs.rmdirSync(source);
  fs.copyFileSync(process.execPath,dir+'/codex.exe',fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(shared+'/resume',"require('node:fs').writeFileSync('proof',JSON.stringify([process.cwd(),process.argv[2]]))");
  a.equal((await resume({resume:other},409)).code,'CWD_UNAVAILABLE');
  a.equal((await resume({skipPermissions:true},409)).code,'FOLDERS_PERMISSION_BYPASS');
  const next=await resume();
  await finished(next.id);
  a.equal(next.cwd,shared);
  a.ok(!next.skipPermissions);
  a.deepEqual(JSON.parse(fs.readFileSync(shared+'/proof','utf8')),[shared,sid]);
});
