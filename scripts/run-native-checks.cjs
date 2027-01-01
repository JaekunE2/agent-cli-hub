'use strict';
// Run only the selected checks. Reuse the existing debug build for JS-only edits.
const {spawn}=require('node:child_process');
const path=require('node:path');
const release=process.argv[2]==='--release';
const staged=release&&process.argv[3]==='--staged';
const dll='dist/native-target/'+(release?'release':'debug')+'/hub_core.dll';
const {pending,focused,imports}=require('./native-check-plan.cjs')(process.argv.slice(staged?5:release?3:2));
const isolated=new Set([...imports,'chbook','ui','relay-ui','surfaces','git-view','git-target','git-branch','git-sync','git-trees','git-ui','git-backup','smart-agents','smart-agy','device','history-work','git-range','window','converter','server','startup','relay-management','relay','board','store','store-app','store-catalog','store-action','store-export','store-settings','store-action-ui','store-session','store-poll','projects','project-options','project-behavior','project-edit','project-start','project-retry','project-fresh','project-folders','project-tier','project-auto','sessions','session-groups','session-archive','history-search','http-input','work-summary','smart-health','preview','schedule-folder','remote','ccd','session-chains','workspace','session-switch','session-console','session-branches','session-isolation','library','gemini','history','chat-send','approval','launch','binding','binding-restart','chat-relay','approval-relay','session-relay','lifecycle','project-memory','local-llm','structured','backup','backup-parallel','memory-relay','session-reference','artifact-reviews','code','code-ui','lifecycle-recovery','send-trace','session-usage','session-agy','session-checks','goal','goal-rounds','policies','migration']);
const env={...process.env,HUB_NATIVE_DEV:release?'0':'1',CCD_NATIVE_RELAY:'0'};
delete env.HUB_STAGED_CHECK;
if(staged){
  env.HUB_STAGED_CHECK=path.resolve(process.argv[4],'payload');
  if(![...pending].every(k=>['window','surfaces','git-view','chbook'].includes(k)))throw Error('Unsupported staged check');
}
async function run(name){
  if(!/^[a-z-]+$/.test(name))throw Error('Invalid check');
  const [suite,...flags]=Object.hasOwn(focused,name)?focused[name]:[name];
  const file=name==='startup'?'check-installed':imports.has(name)?'check-'+name:name==='migration'?'check-migration':'check-native-'+suite;
  const args=name==='startup'?['--startup']:imports.has(name)?['--native']:flags.length?flags:name==='migration'?[dll,'--rank-only']:name==='policies'?[dll]:[];
  const start=Date.now();
  const command=name==='goal-rounds'
    ? ['--test','--test-concurrency=1',...['goal','goal-state','goal-view'].map(n=>path.join(__dirname,'../hub/tests/chat-progress-'+n+'.test.js'))]
    : [path.join(__dirname,file+'.cjs'),...args];
  const child=spawn(process.execPath,command,{
    env,stdio:'inherit',windowsHide:true,cwd:path.join(__dirname,'..')
  });
  const code=await new Promise((resolve,reject)=>child.once('error',reject).once('close',resolve));
  if(code!==0)process.exitCode=1;
  console.log([name,...flags.slice(1)].join(' '),code===0?'passed':'failed',Date.now()-start+'ms');
}
async function main(){
  if(!pending.size)throw Error('Select at least one check');
  const start=Date.now();
  const parallel=[...pending].filter(n=>isolated.has(n));
  // WebView and Chromium fixtures compete for the same desktop and relay timeouts.
  const browser=new Set(['chbook','git-ui','ui','relay-ui','surfaces','git-view','window','code-ui','store-action-ui','store-ui','store-poll','store-settings']);
  const visual=parallel.filter(n=>browser.has(n));
  const queue=parallel.filter(n=>!browser.has(n));
  // Start the slower restart tests first so smaller checks can finish alongside them.
  const priority=n=>['server','chat-relay','binding-restart','relay'].includes(n)?2:['startup','launch','binding'].includes(n)?1:0;
  queue.sort((a,b)=>priority(b)-priority(a));
  const os=require('node:os');
  const budget=release?2:Math.max(1,Math.min(4,Math.floor(os.availableParallelism()/3),
    Math.floor(os.freemem()/2**30)-2));
  const slots=Math.min(queue.length+Number(visual.length>0),budget);
  let left=pending.size;
  const check=async name=>{
    await run(name);
    if(pending.size>1)console.log('Checks remaining:',--left);
  };
  if(slots>1)console.log('Parallel checks:',slots);
  const worker=async(_,i)=>{
    if(i===0)while(visual.length)await check(visual.shift());
    while(queue.length)await check(queue.shift());
  };
  await Promise.all(Array.from({length:slots},worker));
  for(const name of pending)if(!isolated.has(name))await check(name);
  console.log('Selected checks:',pending.size,'wall time:',Date.now()-start+'ms');
}
main().catch(e=>{console.error(e);process.exitCode=1});
