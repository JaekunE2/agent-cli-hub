'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-send-'));
const turn=process.argv.includes('--turn-only');
const key=randomUUID(),id=turn?'297':'chat-test',sid=randomUUID();
const hash=s=>createHash('sha256').update(s).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async fn=>{
  for(let n=0;n<150;n++){if(await fn())return;await pause(30)}
  throw Error('Mock terminal timed out');
};
async function run(){
  fs.writeFileSync(dir+'/.token',key);
  process.env.CCD_NATIVE_RELAY='0';
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  const host=async(url,body,status=200)=>{
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/'+url,{method:body?'POST':'GET',
      headers:{'x-token':key},body:JSON.stringify(body)});
    a.equal(r.status,status);return r.json();
  };
  const api=async(path,body,status=200,headers={})=>{
    const r=await h.api('term/'+path,{method:body?'POST':'GET',headers:{'x-token':key,
      'content-type':'application/json',...headers},body:JSON.stringify(body)});
    const row=await r.json();
    a.equal(r.status,status,path.split('?')[0]+' '+(row.code||''));return row;
  };
  const log=()=>fs.existsSync(dir+'/sent')?fs.readFileSync(dir+'/sent','utf8'):'';
  const meta=update=>host('meta',{id,meta:update});
  const approval=process.argv.includes('--approval-only');
  const code=approval?require('./native-approval.cjs').cli:"const fs=require('fs');process.stdin.setRawMode(true);process.stdin.on('data',b=>{fs.appendFileSync('sent',b);if(b.includes('END-TEST'))process.exit();if(b.includes('CODEX-START'))process.stdout.write('\\x1b[2J\\x1b[H› CODEX-START\\r\\n◦ Working (3s • esc to interrupt)\\r\\n› ');if(b.includes('CODEX-QUEUE'))process.stdout.write('\\x1b[2J\\x1b[HQueued follow-up inputs\\r\\n· CODEX-QUEUE\\r\\n› ');if(b.includes('SHOW-DRAFT'))process.stdout.write('\\x1b[2J\\x1b[H› 작성중');if(b.length===1&&b[0]===27)process.stdout.write('\\x1b[2J\\x1b[H› ');if(b.includes('BEGIN-PROMPT')){console.log('esc to interrupt');setTimeout(()=>process.stdout.write('\\x1b[2J\\x1b[H› '),550)}});fs.writeFileSync('ready','');setTimeout(()=>process.exit(),18000)";
  try{
    const work=path.join(dir,'workspace');
    if(turn)fs.mkdirSync(work);
    const t=await host('spawn',{id,cmd:process.execPath,args:['-e',code],cwd:dir,meta:{agent:'codex',sessionId:sid,status:'idle',...(turn?{cwd:work}:{})}});
    const scope={expectedStartedAt:t.startedAt,expectedSessionId:sid};
    const f={dir,h,host,api,hash,meta,wait,log,scope,id,sid};
    await wait(()=>fs.existsSync(dir+'/ready'));
    if(turn){
      try{return await require('./native-turn-check.cjs')({...f,work})}
      finally{if((await host('info')).terms.some(t=>t.id===id&&t.exited===null))
        await api('send',{id,...scope,text:'END-TEST',submit:true,immediate:true,deliveryId:randomUUID()})}
    }
    if(approval)return await require('./native-approval.cjs').test(f);
    await require('./native-console-receipt.cjs')(f,key);
    await require('./native-chat-delivery.cjs')(f);
    await require('./native-chat-queue.cjs')(f);
    await require('./native-chat-immediate.cjs')(f);
  }finally{
    for(let n=0;n<195;n++){
      if(!(await host('info')).terms.some(t=>t.exited===null))break;
      await pause(100);
    }
    await h.stop(true);
  }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
