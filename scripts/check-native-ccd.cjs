'use strict';
const http=require('node:http'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const token=require('node:crypto').randomUUID();
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ccd-cli-'));
const bin=path.resolve(process.argv[2]||'dist/native-target/'+(process.env.HUB_NATIVE_DEV==='1'?'debug':'release')+'/ccd.exe');
const calls=[];
const server=http.createServer(async(req,res)=>{
  if(req.headers['x-token']!==token)return res.writeHead(401).end('{}');
  let text='';for await(const s of req)text+=s;
  const b=text?JSON.parse(text):{};
  calls.push({url:req.url,method:req.method,b});
  res.setHeader('Content-Type','application/json');
  const send=v=>res.end(JSON.stringify(v));
  if(require('./native-ccd-terminals.cjs').api(req.url,send)!==false)return;
  const now=Date.now();
  if(req.url==='/api/overview')return send({features:{codexChildLaunch:true},terms:[{id:'7',startedAt:20,exited:null,agent:'codex',sessionId:'sid',model:'mock-model',effort:'high',serviceTier:'fast',cwd:root},
    ...['9','12','13'].map(id=>({id,startedAt:25,sessionId:'new-session-'+id,status:'busy',exited:null,agent:'codex'}))],
    attention:[{kind:'structured',id:'q-1'},{kind:'projects',id:'secret-project'}],
    activeApiChats:[{sessionId:'a-1',status:'waiting'}]});
  if(req.url==='/api/work-summary')return send({local:true,limited:false,rows:[
    {at:now-1000,state:'succeeded',result:true},
    {at:now-2000,state:'failed',result:false},
    {at:now-86400000,state:'ok',result:true}
  ]});
  if(req.url.startsWith('/api/chat-progress?')){
    const q=new URL(req.url,'http://127.0.0.1').searchParams;
    const sid=q.get('sessionId'),tid=q.get('termId');
    if(sid==='q-1')return send({available:true,enabled:true,key:'q-1',currentId:'rq1',recent:[{requestId:'rq1',channel:'structured',status:'waiting',endedAt:null,startedAt:now-90000,waitingSince:now-65000}]});
    if(sid==='a-1')return send({available:true,enabled:true,key:'a-1',currentId:'ra1',recent:[{requestId:'ra1',channel:'structured',status:'approval',endedAt:null,startedAt:now-130000,waitingSince:now-125000}]});
    if(tid==='9')return send({available:true,enabled:true,key:'new-session-9',currentId:'rb9',recent:[{requestId:'rb9',status:'running',endedAt:null,percent:55,startedAt:now-30000}]});
    return send({available:false});
  }
  if(req.url==='/api/term/new')return send({...b,id:'8'});
  if(req.url==='/api/transcript/sidechat')return send({ok:true,reply:'검토 결과'});
  if(req.url==='/api/preview')return send({passed:true});
  if(req.url==='/api/gpu/request'&&req.method==='POST')return send({id:'gpu-test-1',status:'granted',gpu:'local:0',gpuIndex:0});
  if(req.url==='/api/gpu/heartbeat'&&req.method==='POST')return send({id:b.id||'gpu-test-1',status:'granted'});
  if(req.url==='/api/gpu/release'&&req.method==='POST')return send({id:b.id||'gpu-test-1',status:'released',ok:true});
  const suffix=req.url.split('/collab')[1];
  if(suffix===''||suffix==='/inbox')return send({messages:[
    {id:'q',from:{sessionId:'self'},replyId:'r'},{id:'r',to:{sessionId:'self'},status:'delivered'}],
    subscriptions:[{id:'sub',subscriberSessionId:'self',status:'fired'}]});
  if(suffix==='/questions')return send({message:{id:'q',status:'delivered'}});
  if(suffix==='/dialogue')return send({reply:{body:'ready'}});
  if(suffix)return send({ok:true});
  res.writeHead(404).end('{}');
});
server.listen(0,'127.0.0.1',async()=>{
  try{
    const env={...process.env,CCD_PORT:String(server.address().port),CCD_TOKEN:token,HUB_SIDECHAT_DEPTH:'0',ACH_TERM_ID:'7'};
    env.ACH_HOOK_PORT=env.CCD_PORT;delete env.CCD_BASE;
    const run=async(args,input='',opts={})=>{
      const p=exec(bin,args,{cwd:root,env:{...env,...opts},windowsHide:true,timeout:9000});
      p.child.stdin.end(input);
      return (await p).stdout.trim();
    };
    const js=path.resolve('hub/ccd.js');
    const legacy=await exec(process.execPath,[js,'new','codex','--parent','t:7','--same-model','--fast','--json'],
        {cwd:root,env,windowsHide:true,timeout:9000});
    const t=JSON.parse(legacy.stdout);
    a.equal(t.cwd,root);a.equal(t.parentStartedAt,20);a.equal(t.model,'mock-model');a.equal(t.effort,'high');
    a.equal(t.serviceTier,'fast');a.equal(t.skipPermissions,false);a.equal(t.rememberPreferences,false);
    await require('./native-ccd-cases.cjs')({root,run,calls});
    await require('./native-ccd-terminals.cjs').test({run,calls});
    const rustBrief=JSON.parse(await run(['hud-brief']));
    const getApi=async p=>{
      const r=await fetch('http://127.0.0.1:'+server.address().port+p,{headers:{'x-token':token}});
      return r.json();
    };
    const jsBrief=await require('../hub/hud-brief').readLocal(getApi);
    a.equal(rustBrief.version,1);
    a.deepEqual(rustBrief.counts,jsBrief.counts);
    a.deepEqual(rustBrief.items.review,jsBrief.items.review);
    a.deepEqual(rustBrief.items.wait.map(r=>r.label),jsBrief.items.wait.map(r=>r.label));
    a.deepEqual(rustBrief.days.today,jsBrief.days.today);
    a.deepEqual(rustBrief.days.yesterday,jsBrief.days.yesterday);
    a.equal(rustBrief.waitTimes.question.known,1);
    a.equal(rustBrief.waitTimes.answer.known,1);
    a.equal(rustBrief.waitStats.all.known,2);
    a.equal(rustBrief.items.busy.find(r=>r.term==='9').percent,55);
    a.ok(Number.isSafeInteger(rustBrief.items.busy.find(r=>r.term==='9').startedAt));
    const raw=JSON.stringify(rustBrief);
    a.ok(!raw.includes('secret-project')&&!raw.includes(root)&&!raw.includes('mock-model'));
    console.log('PASS ccd hud-brief matches JS output and hides private fields');
    const marker='GPU_LOCAL_OK';
    const probe=`console.log(${JSON.stringify(marker)}+' '+JSON.stringify({hasToken:'CCD_TOKEN' in process.env,hasNoDefault:Object.keys(process.env).some(k=>k.toLowerCase()==='nodefaultcurrentdirectoryinexepath'),cuda:process.env.CUDA_VISIBLE_DEVICES,ticket:process.env.CCD_GPU_TICKET}))`;
    const gpuOut=await run(['gpu','run','--mem','1G','--est','1m','--label','test-job','--',process.execPath,'-e',probe],'',{LOCALAPPDATA:root,NoDefaultCurrentDirectoryInExePath:'1'});
    a.ok(gpuOut.includes(marker),'gpu stdout missing marker');
    const gpuEnv=JSON.parse(gpuOut.slice(gpuOut.indexOf(marker)+marker.length).trim());
    a.equal(gpuEnv.hasToken,false,'CCD_TOKEN leaked to child');
    a.equal(gpuEnv.hasNoDefault,false,'NoDefaultCurrentDirectoryInExePath leaked to child');
    a.equal(gpuEnv.cuda,'0');
    a.equal(gpuEnv.ticket,'gpu-test-1');
    const logFile=path.join(root,'Agent CLI Hub','gpu-logs','gpu-test-1.log');
    const exitFile=logFile+'.exit';
    a.ok(fs.existsSync(logFile),'gpu log file missing');
    a.ok(fs.existsSync(exitFile),'gpu exit file missing');
    a.equal(fs.readFileSync(exitFile,'utf8').trim(),'0');
    a.ok(calls.some(c=>c.url==='/api/gpu/heartbeat'&&c.method==='POST'),'heartbeat not called');
    a.ok(calls.some(c=>c.url==='/api/gpu/release'&&c.method==='POST'&&c.b.exitCode===0),'release not called');
    console.log('PASS ccd gpu run strips env, logs output, writes .exit and notifies hub');
  }catch(e){console.error(e.stack);process.exitCode=1}
  finally{server.close();fs.rmSync(root,{recursive:true,force:true})}
});
