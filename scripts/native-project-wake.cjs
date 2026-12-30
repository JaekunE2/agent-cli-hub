'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,key,h,work,wait,overview,card,post})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const cli=path.join(work,'native-binding-cli.cjs');
  fs.writeFileSync(cli,fs.readFileSync(cli,'utf8').replace("if(text.startsWith('reconnect ')){",String.raw`if(text.startsWith('[Hub 팀 협업 알림]')){
    fs.appendFileSync(id+'.wake',JSON.stringify(text)+'\n');
    console.log('›');
    return;
  }
  if(text.startsWith('reconnect ')){`));
  const {project:p}=await post('',{name:'mock',cwd:work,agent:'codex',termIds:[],maxConcurrent:2,
    tasks:['a','b'].map(k=>card(k,{writePaths:[]}))});
  const url='/'+p.id+'/collab';
  const room=async()=>await(await h.api('projects'+url)).json();
  const sessions=[];
  for(const taskId of ['a','b']){
    const {id}=await post('/start',{projectId:p.id,taskId});
    await wait(()=>fs.existsSync(work+'/'+id+'.result'));
    const {sid:sessionId}=JSON.parse(fs.readFileSync(work+'/'+id+'.result'));
    sessions.push({sessionId,termId:id,taskId});
    const meta={status:'idle',turnActive:false,turnEndedAt:Date.now(),needsInput:false};
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',headers:{'x-token':key},body:JSON.stringify({id,meta})});
    a.equal(r.status,200);
  }
  await wait(async()=>(await room()).targets.length===2);
  await post(url+'/wake',{scope:'project',enabled:true});
  const [one,two]=sessions;
  await post(url+'/dialogue',{sessions:[one,one],topic:'not allowed'},400);
  const v=await post(url+'/dialogue',{sessions,topic:'untrusted user topic'});
  a.equal(v.status,'delivered');
  const file=work+'/'+two.termId+'.wake';
  await wait(()=>fs.existsSync(file));
  const text=fs.readFileSync(file,'utf8');
  a.match(text,/ccd collab inbox/);a.ok(!text.includes('untrusted user topic'));
  await wait(async()=>(await room()).targets.some(t=>t.taskId==='b'&&t.state==='전달 완료'));
  a.equal((await overview()).terms.length,2);
  a.ok(!fs.existsSync(work+'/'+one.termId+'.wake'));
  await post(url+'/wake',{scope:'project',enabled:false});
  a.equal(fs.readFileSync(file,'utf8').trim().split('\n').length,1);
  console.log('PASS opt-in delivery to one matching terminal, receipt and unchanged session count');
};
