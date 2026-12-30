'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
module.exports=async({call,term,dir,h,key,relay})=>{
  const setup=await call('hooks/snippet');
  const base=fs.realpathSync(require('./native-check-assets.cjs')().bin);
  const exe=fs.realpathSync(setup.scriptPath),bin=path.dirname(exe);
  a.equal(path.basename(exe),'hub-server.exe');
  a(bin===base||(process.env.HUB_NATIVE_DEV==='1'&&/^check-[a-z0-9]+$/i.test(path.basename(bin))
    &&path.dirname(bin)===path.dirname(base)));
  a.match(setup.command,/ --report-tool$/);
  for(const phase of ['PreToolUse','PostToolUse','PostToolUseFailure']){
    a.equal(setup.claudeSettings.hooks[phase][0].hooks[0].command,setup.command);
  }
  await call('hooks/install-claude','POST',{},403);
  await call('term/external','POST',{kind:'bad',remoteHost:'never'},409);
  await call('term/external','POST',{kind:'bad',admin:true},403);
  const tid=String(term.id),hooks=path.join(dir,'data','hooks');
  await call('hooks/event','POST',{termId:tid,tool:'Read',expectedStartedAt:1},409);
  const remote=await require('./native-hook-remote.cjs')(relay,term);
  const feeds=await require('./native-hook-sockets.cjs')(h,key,term);
  await call('hooks/event','POST',{termId:tid,tool:'Read',status:'start',target:'/private/demo.rs'});
  const data={tool_name:'Read',tool_input:{file_path:'/private/demo.rs',command:'should-never-appear'},
    hook_event_name:'PostToolUse',tool_response:{data:'must-not-log'}};
  const env={SystemRoot:process.env.SystemRoot,USERPROFILE:dir,HOME:dir,ACH_TERM_ID:tid,ACH_HOOK_DIR:hooks,ACH_HOOK_PORT:String(h.port)};
  const run=()=>execFileSync(exe,['--report-tool'],{input:JSON.stringify(data),windowsHide:true,cwd:dir,env});
  run();
  await feeds();
  await remote();
  const raw=fs.readFileSync(path.join(hooks,'term-'+tid+'.jsonl'),'utf8');
  a.doesNotMatch(raw,/private|should-never-appear|must-not-log/);
  a.equal(raw.trim().split('\n').length,2);
  const r=await call('hooks/events?termId='+encodeURIComponent(tid));
  a.equal(r.source,'hook');a.equal(r.events.at(-1).target,'demo.rs');a.equal(r.events.at(-1).status,'done');
  env.ACH_TERM_ID='../invalid';run();
  a.deepEqual(fs.readdirSync(hooks),['term-'+tid+'.jsonl']);
  console.log('PASS scoped native tool hook, private input, stale generation and isolated install guard');
};
