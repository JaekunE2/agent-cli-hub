'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cwd,get,key})=>{
  a.ok(cwd.includes('native-ui-'));
  const projectId='work',id='f'.repeat(32);
  const turn={id,prompt:'기존 요청',reply:'D:\\TEST_PRIVATE_FOLDER\\memo '+key,state:'answered',version:'',
    blueprint:{tasks:[{id:'test',title:'기존 계획',detail:'검증',after:[],writePaths:[]}],revision:1}};
  const chat='chat-'+require('node:crypto').randomUUID();
  const saved={id:chat,messages:[{role:'assistant',text:'이전 응답'}],
    pendingQuestions:[{title:'HIDDEN_ACCOUNT',secret:true}]};
  fs.mkdirSync(cwd+'/data/structured-chat',{recursive:true});
  fs.writeFileSync(cwd+'/data/structured-chat/'+chat+'.json',JSON.stringify(saved),{flag:'wx'});
  const task={id:'task',title:'완료',stage:'done',lastRun:{apiChatId:chat}};
  const earlier={id:'1'.repeat(32),version:'',state:'delegated',taskIds:['task']};
  const data={projects:[{id:projectId,agent:'codex',name:'합성',revision:1,account:'HIDDEN_ACCOUNT',cwd,tasks:[task]}],
    links:{work:{leaderSettings:{agent:'codex',account:'HIDDEN_ACCOUNT',effort:'',model:''},leaderTurns:[earlier,turn]}}};
  fs.mkdirSync(cwd+'/data',{recursive:true});
  fs.writeFileSync(cwd+'/data/projects.json',JSON.stringify(data),{flag:'wx'});
  const query=async(method,role,body,status)=>{
    const suffix=method==='GET'?'?projectId=work&receipt='+id:'';
    const response=await get('/api/projects/leader'+suffix,{},method,role,Buffer.from(JSON.stringify(body)).toString('base64'));
    a.equal(response.status,status,method+' '+role);
    const text=response.body.toString('utf8');
    a.ok(!text.includes('HIDDEN_ACCOUNT')&&!text.includes('TEST_PRIVATE_FOLDER')&&!text.includes(key));
    return JSON.parse(text);
  };
  await query('GET','readonly',{},403);
  await query('PUT','full',{projectId,settings:null},403);
  const b={projectId,id,decision:'discard'};
  await query('POST','readonly',b,403);
  await query('POST','full',{...b,account:'other'},403);
  const latest=await query('GET','full',{},200);
  a.equal(latest.receipt.state,'approval');
  const live=latest.turns[0].cards[0].activity;
  a.equal(live.destination.id,chat);
  a.equal(live.question,'[비공개 입력]');
  a.equal(live.messages[0].text,'이전 응답');
  a.equal((await query('POST','full',b,200)).turn.state,'discarded');
  a.equal((await query('GET','full',{},200)).receipt.state,'discarded');
  console.log('PASS leader relay role, private paths, account masking and saved-plan discard');
};
