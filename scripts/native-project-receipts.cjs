'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
module.exports=(cwd,p)=>{
  const task=id=>({id,title:'sample '+id,stage:'planned',after:[],detail:''});
  p.tasks.push(...['valid','changed','old'].map(task));
  // Fixed pre-migration receipt layout. Missing fields in these arrays were encoded as null.
  const signature=title=>hash(JSON.stringify([
    cwd,null,null,null,null,null,null,null,null,null,
    ['codex',null,null,null,null,null,null,null],null,
    [null,null,null,null,title,'',[],null],cwd,
    null,null,null,null,null,null,null,null,null,null,null,null,'planned',null,null
  ]));
  const prefix=cwd+'/data/project-pending/';
  fs.mkdirSync(prefix);
  for(const t of p.tasks.slice(1)){
    const body={projectId:p.id,taskId:t.id,at:Date.now()-(t.id==='old'?910000:0),autoDispatch:true,
      basis:signature(t.title)};
    fs.writeFileSync(prefix+hash(JSON.stringify([p.id,t.id]))+'.json',JSON.stringify(body));
    if(t.id==='changed')t.title='after-save';
  }
  const pending=crypto.randomUUID(), digest=hash('project-chat-v1:'+pending);
  const id='chat-'+[digest.slice(0,8),digest.slice(8,12),digest.slice(12,16),
    digest.slice(16,20),digest.slice(20,32)].join('-');
  const chat={id,projectId:p.id,taskId:'ai',agent:'local',cwd,allowReadTools:false,
    projectReadOnly:true,projectReceipt:hash('fixture'),status:'done',
    messages:[{role:'user',text:'read'},{role:'assistant',text:'result'}]};
  fs.mkdirSync(cwd+'/data/structured-chat');
  fs.writeFileSync(cwd+'/data/structured-chat/'+id+'.json',JSON.stringify(chat));
  p.tasks.push({...task('ai'),writePaths:[],nativeLaunch:{runId:pending,agent:'local',source:'task',
    at:Date.now(),apiAttemptId:pending}});
  p.tasks.push({...task('retry'),stage:'doing',reviewStatus:'rejected',retryCount:1,
    lastRun:{termId:'old',runId:crypto.randomUUID(),retryRequest:{id:'a'.repeat(32)}}});
  return project=>{
    const [,valid,changed,old,ai,retry]=project.tasks;
    a.equal(retry.reviewPaused,true);a.equal(retry.reviewStatus,'error');a.equal(retry.retryCount,1);
    a.match(valid.launchBlock.message,/이전 서버/);
    a.equal(changed.launchBlock,undefined);a.equal(old.launchBlock,undefined);
    a.equal(ai.lastRun.apiChatId,id);
    a.equal(ai.lastRun.apiState,'done');
    a.equal(ai.stage,'review');
    a.deepEqual(project.sessionIds,[id]);
    a.equal(fs.readdirSync(cwd+'/data/structured-chat').length,1);
  };
};
