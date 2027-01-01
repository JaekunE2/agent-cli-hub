'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,wait,create,state,dir})=>{
  if(process.platform!=='win32')return;
  a.ok(path.basename(dir).startsWith('hub-structured-')&&path.dirname(create.cwd)===dir);
  create={...create,cwd:fs.mkdtempSync(path.join(create.cwd,'isolated-'))};
  const change=enabled=>api({action:'windows-acl-sandbox',enabled},200,{},{},'local-llm/settings');
  const {id}=await api(create,201);
  const {settingsRevision}=await api({...create,id,revision:0,action:'configure',allowHostCommands:true});
  const source=path.join(create.cwd,'acl.txt');
  const net=require('node:net'),{once}=require('node:events');
  let received=0;
  const listener=net.createServer(socket=>{received++;socket.end()});
  listener.listen(0,'127.0.0.1').unref();
  await once(listener,'listening');
  const port=listener.address().port;
  const control=()=>once(net.connect(port,'127.0.0.1'),'close');
  fs.writeFileSync(path.join(create.cwd,'acl.cjs'),[
    "const fs=require('node:fs'),a=require('node:assert/strict');",
    "const path=require('node:path');",
    "for(const k of ['TEMP','TMP','LOCALAPPDATA']){",
    "  const p=process.env[k];a.ok(p.startsWith(process.cwd()+path.sep));",
    "  a.ok(fs.statSync(p).isDirectory());",
    "}",
    "fs.writeFileSync(path.join(process.env.TEMP,'probe.txt'),'private');",
    "a.ok(!fs.existsSync('.env'));",
    "a.ok(!process.env.CCD_PORT&&!process.env.USERPROFILE);",
    "console.log(fs.readFileSync(process.argv[2],'utf8'));",
    "fs.writeFileSync(process.argv[2],'isolated');",
    "const probe=require('node:net').connect("+Number(port)+",'127.0.0.1',()=>{probe.end();process.exitCode=1});",
    "probe.setTimeout(2000,()=>{probe.destroy();process.exitCode=1});",
    "probe.on('error',e=>{a.equal(e.syscall,'connect');",
    "  a.ok(['EACCES','EPERM','ETIMEDOUT'].includes(e.code));console.log('network denied',e.code)});"
  ].join('\n'));
  fs.writeFileSync(path.join(create.cwd,'.env'),'synthetic fixture only');
  const send=async args=>{
    const {revision}=await api(null,200,{id});
    const text='tool:|run_command|'+JSON.stringify({command:process.execPath,args});
    await api({id,action:'send',settingsRevision,revision,text},202);
    return wait(id,c=>c.prompt||c.status==='failed');
  };
  const registered=process.env.CCD_TEST_REGISTERED_APPCONTAINER==='1';
  const answer=async(before,status,value)=>{
    // Even rejected, stale or malformed test replies must never grant consent by default.
    a.ok(value==='deny'||(registered&&value==='allow-once'));
    const msg={id,action:'answer',settingsRevision,promptId:before.prompt.id,value};
    await api({...msg,args:['different']},409);
    await api(msg);
    const done=await wait(id,c=>['done','failed'].includes(c.status));
    if(status) a.equal(done.status,status,done.error);
    await api(msg,409);
    return done;
  };
  fs.writeFileSync(source,'test-sample\n');
  await change(true);
  try{
    a.equal((await send(['../outside'])).status,'failed');
    a.equal((await send(['.env'])).status,'failed');
    // Node's default realpath walk needs access to ancestors outside the private directory.
    const args=['--preserve-symlinks-main','acl.cjs','acl.txt'];
    const file=path.join(dir,'data/local-llm-settings.json');
    const saved=fs.readFileSync(file);
    fs.writeFileSync(file,JSON.stringify({...JSON.parse(saved),windowsAclSandbox:'invalid'}));
    try{a.equal((await send(args)).status,'failed')}finally{fs.writeFileSync(file,saved)}
    const first=await send(args);
    a.ok(first.prompt,first.error);
    a.match(first.prompt.title,/AppContainer[\s\S]*임시 프로필/);
    a.ok(first.prompt.expiresAt>Date.now());
    a.deepEqual((await api(null,200,{id})).prompt,first.prompt);
    if(!registered){
      await answer(first,'failed','deny');
      a.equal(fs.readFileSync(source,'utf8'),'test-sample\n');
      console.log('PASS isolation input guards, prompt, denial and rejected replay');
      console.log('SKIP approval, stale input/settings and live AppContainer checks (explicit consent required)');
      return;
    }
    fs.writeFileSync(source,'test-sample-2\n');
    await answer(first,'failed','allow-once');
    const second=await send(args);
    await control();
    a.equal(received,1);
    await answer(second,'done','allow-once');
    a.equal(received,1,'isolated client reached the listener');
    await control();
    a.equal(received,2);
    const out=JSON.parse(state.calls.at(-1).messages.at(-1).content);
    a.equal(out.exitCode,0,out.stderr);
    a.match(out.stdout,/test-sample-2/);
    a.match(out.stdout,/network denied/);
    console.log('PASS registered AppContainer text read, private write and blocked loopback');
    a.equal(fs.readFileSync(source,'utf8'),'test-sample-2\n');
    const third=await send(args);
    await change(false);
    await answer(third,'failed','allow-once');
    console.log('PASS file snapshot, one-use approvals and settings changes');
  }finally{listener.close();await change(false)}
};
