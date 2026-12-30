'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
if(require.main===module){
  if(process.argv.includes('--print')){
    a.match(path.basename(process.cwd()),/^hub-review-/);
    a.match(path.basename(process.env.USERPROFILE),/^native-launch-/);
    const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1];
    a.ok(process.env.ANTHROPIC_API_KEY==='fixture-only');
    a.ok(!process.env.CLAUDE_CODE_OAUTH_TOKEN);
    a.equal(arg('--permission-mode'),'plan');a.equal(arg('--tools'),'');
    a.equal(arg('--model'),'demo');a.equal(arg('--effort'),'high');
    a.ok(args.includes('--strict-mcp-config')&&args.includes('--no-session-persistence'));
    const s=fs.readFileSync(0,'utf8');a.ok(s.includes('fixture card'));
    const result=s.includes('follow-up')?'done':'HUB_NEEDS_INPUT: choose';
    console.log(JSON.stringify({type:'result',subtype:'success',result}));
    return;
  }
  process.env.ANTHROPIC_API_KEY='fixture-only';
  process.argv.push('--project-only','--api-only','--provider-check');
  require('./check-native-launch.cjs');
}
module.exports=async({dir,key,work,card,post,h,wait,overview})=>{
  a.ok(process.env.ANTHROPIC_API_KEY==='fixture-only');
  fs.copyFileSync(__filename,dir+'/mock.cjs');
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\n"'+process.execPath+'" "%~dp0mock.cjs" %*\r\n');
  const target={agent:'claude-api',model:'demo',effort:'high'};
  const tasks=[card('a',{writePaths:[],kind:'plan',detail:'fixture card'})];
  const {project:p}=await post('',{name:'api',cwd:work,termIds:[],tasks,execution:{card:target}});
  const task=async()=>(await (await h.api('projects?board='+p.id)).json()).projects[0].tasks[0];
  const start={projectId:p.id,taskId:'a'};
  await post('/start',start,403,{'x-hub-relay-role':'full'});
  const {id}=await post('/start',start);
  a.equal((await post('/start',start)).id,id);
  await wait(async()=>(await task()).reviewStatus==='awaiting-input');
  const r=await h.api('structured-chat',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({action:'send',id,text:'follow-up',revision:2,deliveryId:'fixture-follow-up'})});
  a.equal(r.status,202);
  await wait(async()=>(await task()).stage==='review');
  a.equal((await task()).lastSessionId,id);
  a.equal((await overview()).terms.length,0);
  console.log('PASS local manual Claude API, read-only model, effort, same chat, no terminal');
};
