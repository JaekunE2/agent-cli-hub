'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'app-session-'));
const sid=require('node:crypto').randomUUID(),key=require('node:crypto').randomUUID();
const wait=async fn=>{
  for(let i=0;i<320;i++){if(await fn())return;await new Promise(r=>setTimeout(r,50))}
  throw Error('Test CLI did not finish');
};
async function run(){
  const work=path.join(dir,'original'),sessions=dir+'/.codex/sessions';
  for(const d of [work,sessions,dir+'/data'])fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(sessions+'/rollout-'+sid+'.jsonl',[
    {type:'session_meta',payload:{id:sid,cwd:work}},
    {type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:'mock app'}]}}
  ].map(row=>JSON.stringify(row)).join('\n')+'\n');
  fs.writeFileSync(dir+'/data/apps.json',JSON.stringify({apps:[{id:'pinned',cwd:dir,name:'Test',session:{pinnedSessionId:sid}}]}));
  // Only the temporary mock is discoverable on the test server's PATH.
  fs.writeFileSync(dir+'/mock.cjs',`
    const t=setInterval(()=>{if(require('node:fs').existsSync(__dirname+'/finish'))clearInterval(t)},30);
    setTimeout(()=>clearInterval(t),15000).unref();
  `);
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\necho %1 %2>>calls.log\r\n"'+process.execPath+'" "%~dp0mock.cjs"\r\n');
  const old=process.env.PATH;
  let h;
  try{
    process.env.PATH=dir;
    process.env.CCD_NATIVE_RELAY='0';
    h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  }finally{process.env.PATH=old}
  const open=async()=>{
    const r=await h.api('apps/pinned/session/open',{method:'POST',headers:{'x-token':key}});
    const data=await r.json();a.equal(r.status,200,data.error);return data;
  };
  try{
    const send=async(url,body,status)=>{
      const r=await h.api(url,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
      const t=await r.json();a.equal(r.status,status,url+' '+t.code);return t;
    };
    const req={kind:'codex',resume:sid,cwd:dir};
    const [first,direct]=await Promise.all([open(),send('term/new',req,200)]);
    a.equal(first.term.id,direct.id);
    a.deepEqual([first.existing,direct.existing].sort(),[false,true]);
    a.equal((await send('term/new',{...req,kind:'claude'},409)).code,'TERMINAL_CHANGED');
    await send('recent/hide',{id:sid},409);
    const again=await open();
    a.equal(again.existing,true);
    a.equal(first.term.id,again.term.id);
    a.equal(first.term.sessionId,sid);
    a.equal(first.term.cwd,work);
    await wait(()=>fs.existsSync(work+'/calls.log'));
    a.equal(fs.readFileSync(work+'/calls.log','utf8').trim(),'resume '+sid);
    a.ok(!fs.existsSync(dir+'/calls.log'));
    console.log('PASS pinned and direct resume, original folder, single PTY, wrong agent and active deletion blocked');
  }finally{
    fs.writeFileSync(dir+'/finish','');
    await wait(async()=>!(await (await h.api('overview')).json()).terms.some(t=>t.exited===null));
    await h.stop(true);
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
