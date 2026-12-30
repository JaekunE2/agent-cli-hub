'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
exports.start=async(dir,key)=>{
  const cli=path.join(dir,'fake-bin'),usage=path.join(dir,'profiles');
  fs.mkdirSync(cli);fs.mkdirSync(usage);
  fs.copyFileSync(path.join(__dirname,'native-structured-app-server.cjs'),path.join(cli,'rpc.cjs'));
  fs.copyFileSync(path.join(__dirname,'native-structured-handoff-cli.cjs'),path.join(cli,'handoff.cjs'));
  fs.writeFileSync(path.join(cli,'codex.cmd'),[
    '@echo off',
    'if "%1"=="" (',
    '  "'+process.execPath+'" "%~dp0handoff.cjs"',
    '  exit /b',
    ')',
    'if "%1"=="app-server" (',
    '  "'+process.execPath+'" "%~dp0rpc.cjs"',
    '  exit /b',
    ')',
    'if not "%1"=="exec" exit /b 1',
    'if not "%3"=="read-only" exit /b 1',
    'echo {"tasks":[{"answer":"synthetic CLI answer"}]}>output.json',
  ].join('\r\n')+'\r\n');
  require('./native-structured-claude.cjs').setup(cli);
  require('./native-structured-acp.cjs').setup(cli);
  const saved=process.env.PATH,oldUsage=process.env.CCD_USAGE_DIR;
  const oldClaude=process.env.CLAUDE_CONFIG_DIR;
  try{
    process.env.CLAUDE_CONFIG_DIR=path.join(dir,'.claude');
    process.env.PATH=cli+path.delimiter+require('./native-structured-cross-review.cjs').bin;
    process.env.CCD_USAGE_DIR=usage;
    return await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  }finally{
    process.env.PATH=saved;
    if(oldClaude===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=oldClaude;
    if(oldUsage===undefined)delete process.env.CCD_USAGE_DIR;else process.env.CCD_USAGE_DIR=oldUsage;
  }
};
exports.check=async({api,get,wait,create,state,dir})=>{
  const count=state.calls.length;
  for(const agent of ['claude','codex']){
    const init={agent,action:'create',account:'default',cwd:create.cwd};
    const {accounts}=await api(null,200,{agent});
    a.equal(accounts[0].id,'default');
    await api(init,401,{},{"x-token":"untrusted"});
    await api(init,403,{},{'x-real-ip':'192.0.2.1'});
    const {id}=await api(init,201);
    const body={id,action:'send',revision:0,text:'test'};
    await api(body,403,{},{'x-real-ip':'192.0.2.1'});
    await api({...body,action:'queue'},403);
    await api({...body,action:'dot-send'},403);
    a.equal((await get(id)).revision,0);
    if(agent==='codex'){
      await api(body,202);
      const done=await wait(id,v=>v.status==='done'||v.status==='failed');
      a.equal(done.messages.at(-1).text,'synthetic CLI answer',done.error);
      const part=await get(id,{after:1,offset:10});
      a.equal(part.completedFrom,10);
      a.equal(part.messages[0].text,'CLI answer');
    }
  }
  a.equal(state.calls.length,count);
  a.equal(fs.existsSync(path.join(dir,'work','output.json')),false);
};
exports.stop=async(host,dir)=>{
  fs.writeFileSync(path.join(dir,'mock-complete'),'');
  for(let i=0;i<190;i++){
    const {terms}=await (await host.api('overview')).json();
    if(terms.every(t=>t.exited!==null))return host.stop(true);
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  a.fail('Isolated CLI did not stop');
};
