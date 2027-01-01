'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,key,h,work,wait,overview})=>{
  const cli='native-binding-cli.cjs';
  a.ok(path.basename(dir).startsWith('native-launch-'));
  fs.writeFileSync(dir+'/config.json',JSON.stringify({versionStorageDir:path.join(dir,'versions')}),{flag:'wx'});
  if(process.argv.includes('--capacity-check')){
    const mock=fs.readFileSync(path.join(__dirname,cli),'utf8').replace("console.log('esc to interrupt')","console.log('›')");
    fs.writeFileSync(path.join(work,cli),mock,{flag:'wx'});
  }else fs.copyFileSync(path.join(__dirname,cli),path.join(work,cli));
  fs.writeFileSync(work+'/project-test','');
  fs.copyFileSync(path.join(__dirname,'native-project-picker.cjs'),dir+'/pick.cjs');
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif "%1"=="exec" goto pick\r\necho %* >> %ACH_TERM_ID%.args\r\n"'+process.execPath+'" "'+cli+'" 2> %ACH_TERM_ID%.err\r\nexit /b\r\n:pick\r\n"'+process.execPath+'" "%~dp0pick.cjs"\r\n');
  const post=async(route,body,status=200,extra={})=>{
    const r=await h.api('projects'+route,{method:'POST',headers:{'x-token':key,
      'content-type':'application/json',...extra},body:JSON.stringify(body)});
    const v=await r.json();a.equal(r.status,status,route+' '+(v.error||r.status));return v;
  };
  const card=(id,opts)=>({id,title:'card '+id,stage:'planned',after:[],detail:'check only',...opts});
  if(process.argv.includes('--requests-check'))return require('./native-project-requests.cjs').local({post,h,key,work,card,overview,wait});
  for(const mode of ['tier','subchat','harness','review','dialogue','wake','team','improvement','activity','focus','baseline'])if(process.argv.includes('--'+mode+'-check'))
    return await require('./native-project-'+mode+'.cjs')({dir,key,work,card,post,h,wait,overview});
  if(process.argv.includes('--api-only'))return await require('./native-project-api.cjs')({dir,key,work,card,post,h,wait,overview});
  if(process.argv.includes('--auto-only'))return await require('./native-project-auto.cjs')({dir,work,h,key,card,post,wait,overview});
  const {project:p}=await post('',{name:'mock',cwd:work,agent:'codex',termIds:[],maxConcurrent:1,
    model:'sample',effort:'medium',tasks:[card('a',{writePaths:[]}),card('b',{after:['a']}),card('c')]});
  const start=(taskId,...args)=>post('/start',{projectId:p.id,taskId},...args);
  await start('a',403,{'x-hub-relay-role':'full'});
  await start('b',409);
  await start('missing',404);
  const pair=await Promise.all([start('a'),start('a')]);
  a.equal(pair[0].id,pair[1].id);
  a.equal(pair.filter(v=>v.alreadyRunning).length,1);
  const id=pair[0].id,file=work+'/'+id;
  await start('c',409);
  const board=async()=>(await (await h.api('projects')).json()).projects[0];
  await wait(()=>fs.existsSync(file+'.result'));
  const {sid}=JSON.parse(fs.readFileSync(file+'.result'));
  await wait(async()=>(await board()).sessionIds.includes(sid));
  const q=await board();
  a.equal(q.tasks[0].stage,'doing');
  a.equal(q.tasks[0].lastSessionId,sid);
  a.deepEqual(q.termIds,[id]);
  a.equal(q.sessionRuns[0].taskId,'a');
  a.equal((await start('a')).id,id);
  a.ok(!JSON.stringify((await overview()).terms).includes('check only'));
  a.match(fs.readFileSync(file+'.args','utf8'),/--sandbox read-only -a never.*-m sample/);
  const inputs=fs.readFileSync(file+'.inputs','utf8').trim().split('\n');
  a.equal(inputs.length,1);
  a.match(require('./native-project-unwrap.cjs')(dir,JSON.parse(inputs[0])),/card a.*check only.*읽기 전용/s);
  if(process.argv.includes('--observe-only'))return await require('./native-project-observe.cjs')({dir,h,key,q,id,sid,wait,board,post,work});
  if(process.argv.includes('--retry-only'))return await require('./native-project-retry.cjs')({dir,post,h,q,id,sid,file,wait,board});
  if(process.argv.includes('--fresh-check'))return await require('./native-project-fresh.cjs')({dir,work,h,post,q,id,sid,wait,board,overview});
  await require('./native-project-followup.cjs')({dir,work,key,h,wait,overview,post,card,board,q,id,sid,file});
  console.log('Project start OK: one terminal, one input, bound session, role, dependency and capacity guards');
};
