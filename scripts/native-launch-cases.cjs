'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),crypto=require('node:crypto');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
module.exports=async({dir,sid,work,post,wait,done})=>{
  await require('./native-window-shortcut.cjs')();
  const launchId=crypto.randomUUID();
  const b={kind:'codex',resume:sid,cwd:dir,launchId,model:'test-mini',effort:'high'};
  const lookup='launch?poll=1';
  a.equal((await post(lookup,b,409)).code,'DELIVERY_MISSING');
  await post('new',b,403,{'cf-connecting-ip':'127.0.0.1'});
  for(const kind of ['gitbash','ubuntu']){
    await post('new',{kind},403,{'cf-connecting-ip':'127.0.0.1'});
    await post('new',{kind,resume:sid},409);
  }
  for(const bad of [{resume:crypto.randomUUID(),recoverMissingSource:true},{kind:'claude'},
    {model:'a&b'},{cmd:'cmd'},{parentTermId:'bad'},{resume:'',cwd:dir+'/absent'}]){
    await post('new',{...b,launchId:crypto.randomUUID(),...bad},409);
  }
  const badAccount={...b,account:'missing'};
  await post('new',badAccount,400);
  a.equal((await post(lookup,badAccount,409)).code,'DELIVERY_MISSING');
  fs.mkdirSync(dir+'/ai-usage');
  fs.mkdirSync(dir+'/profile');
  const authPath=require('node:path').join(dir,'profile','auth.json');
  fs.writeFileSync(authPath,'{}');
  fs.writeFileSync(dir+'/ai-usage/accounts.json',JSON.stringify({accounts:[{type:'codex',id:'mock',authPath}]}));
  a.equal((await post('new',{...b,account:'mock'},409)).code,'PROFILE_MISMATCH');
  const [t,u]=await Promise.all([post('new',b),post('new',b)]);
  const prefs=JSON.parse(fs.readFileSync(dir+'/account-prefs.json'));
  a.equal(prefs.byAccount['__cli__:codex'].model,'test-mini');
  a.equal(prefs.byCli.codex.effort,'high');
  a.equal(t.id,u.id);a.ok(t.replayed||u.replayed);
  a.equal(t.sessionId,sid);a.equal(t.cwd,work);
  a.equal((await post('new',{kind:'codex',resume:sid})).id,t.id);
  await post('new',{...b,title:'another'},409);
  await post('new',{kind:'claude',parentTermId:t.id,windowParent:{termId:t.id,sessionId:'other'}},409);
  const c=await post('new',{kind:'claude',parentTermId:t.id,windowParent:{termId:t.id,sessionId:''}});
  a.equal(c.parentStartedAt,t.startedAt);
  a.equal(c.cwd,work);a.equal(c.parentTermId,t.id);a.notEqual(c.id,t.id);
  a.equal(c.windowParent.sessionId,sid);
  const path=dir+'/data/terminal-launches/'+sha(launchId)+'.json';
  const input=Object.fromEntries(Object.keys(b).sort().map(k=>[k,b[k]]));
  const stamp=sha(JSON.stringify({input,local:true}));
  const {hash,result}=JSON.parse(fs.readFileSync(path,'utf8'));
  a.equal(hash,sha(JSON.stringify({deliveryId:launchId,stamp})));
  a.deepEqual(result,{ok:true,id:t.id,startedAt:t.startedAt,existing:false});
  fs.writeFileSync(path,JSON.stringify({hash}));
  a.equal((await post(lookup,b)).id,t.id);
  const log=id=>work+'/'+id+'.log';
  await wait(()=>fs.existsSync(log(t.id))&&fs.existsSync(log(c.id)));
  const args=id=>fs.readFileSync(log(id),'utf8').trim();
  a.ok(args(t.id).includes('test-mini')&&args(t.id).includes('high')&&args(t.id).endsWith('resume '+sid));
  const prefix='claude --session-id '+c.sessionId+' --settings ';
  a.ok(args(c.id).startsWith(prefix));
  const settings=JSON.parse(fs.readFileSync(args(c.id).slice(prefix.length).replace(/^"|"$/g,'')));
  for(const name of ['PreToolUse','PostToolUse','PostToolUseFailure']){
    a.equal(settings.hooks[name][0].matcher,'^(Agent|Task)$');
    a.match(settings.hooks[name][0].hooks[0].command,/ --report-tool$/);
  }
  const opts={kind:'codex',parentTermId:t.id,parentStartedAt:t.startedAt,cwd:work,
    model:'test-mini',effort:'high',serviceTier:'fast',rememberPreferences:false};
  await post('new',{...opts,parentStartedAt:t.startedAt+1},409);
  const child=await post('new',opts);
  await wait(()=>fs.existsSync(log(child.id)));
  a.equal(child.parentTermId,t.id);
  a.equal(child.serviceTier,'fast');
  a.ok(args(child.id).includes('test-mini')&&args(child.id).includes('service_tier=')&&args(child.id).includes('fast'));
  a.ok(!args(child.id).includes('bypass-approvals'));
  await done();
  a.equal(fs.readdirSync(work).length,3);
  a.equal((await post('new',b,409)).code,'TERMINAL_CHANGED');
  await require('./native-launch-preferences.cjs')({dir,post,prefs,wait});
  await require('./native-cursor-launch.cjs')({dir,work,post,wait,sid});
  console.log('PASS concurrent launch, original cwd, parent, arguments, receipts and stale replay');
};
