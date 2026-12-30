'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({h,work,key,post,plan,calls})=>{
  const {project}=await post('',{name:'리더 테스트',cwd:work,useWiki:true,agent:'codex',termIds:[],tasks:[]});
  const projectId=project.id;
  const wiki=await h.api('project-wiki?id='+projectId,{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({action:'save',id:'home',updatedAt:0,body:'leader-fixture: 고유한테스트참고자료'})});
  a.equal(wiki.status,200);
  const put=async(settings,expected=200)=>{
    const r=await h.api('projects/leader',{method:'PUT',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({projectId,settings})});
    const data=await r.json();a.equal(r.status,expected,data.error);return data;
  };
  await put({agent:'local',model:'fake'},400);
  await put({...plan,serverId:'missing'},400);
  await put({agent:'codex',account:'missing',model:'',effort:''},400);
  const configured=await put(plan);
  a.equal(configured.effectiveAgent,'local');
  a.equal(configured.effectiveSettings.serverLabel,'등록된 서버');
  const id='1'.repeat(32);
  const send=(body,status)=>post('/leader',{projectId,id,version:'',...body},status);
  const get=async()=>await (await h.api('projects/leader?compact=1&projectId='+projectId+'&receipt='+id)).json();
  const body={prompt:'leader-fixture '+key,planFirst:true};
  const n=calls.length;
  const {turn}=await send(body);
  a.equal(turn.state,'answered',turn.reply);
  a.equal(turn.pendingApproval,true);
  const [first,next]=turn.proposalIds;
  const update=await require('./native-project-feed.cjs')({h,projectId,id,first});
  a.equal((await get()).receipt.state,'approval');
  a.deepEqual((await send(body)).turn.proposalIds,[first,next]);
  a.equal(calls.length,n+1);
  a.ok(!JSON.stringify(calls).includes(key));
  a.match(JSON.stringify(calls.at(-1)),/고유한테스트참고자료/);
  await send({decision:'approve-selected',selectedIds:[next]},400);
  const edit={id:first,title:'수정',detail:'변경 확인'};
  a.equal((await send({decision:'edit',edit})).turn.planRevision,1);
  await update();
  await send({decision:'approve'},409);
  fs.writeFileSync(work+'/leader-guard.txt','file changed');
  await send({decision:'approve',planRevision:1},409);
  a.equal((await send({decision:'discard',planRevision:1})).turn.state,'discarded');
  a.equal((await get()).receipt.state,'discarded');
  await require('./native-project-approve.cjs')({h,send,projectId,body});
  await require('./native-project-version-leader.cjs')({h,key,work,plan,post});
  console.log('PASS leader plan, edit, receipt, revision, changed file, dependency, discard and dispatch');
};
module.exports.answer=()=>({
  intent:'run',reply:'검토',
  tasks:[{title:'우선 검토',detail:'check only',kind:'dev',after:[],writePaths:[]},
    {title:'이후 검토',detail:'review',kind:'dev',after:[1],writePaths:['leader-guard.txt']}]
});
