'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

// Switch targets mid-request.
async function delayed(ctx,body,change){
  const {url,headers}=ctx;
  const gate=Promise.withResolvers(),started=Promise.withResolvers();
  const data=JSON.stringify(body);
  async function* chunks(){
    yield data.slice(0,-1);
    started.resolve();
    await gate.promise;
    yield '}';
  }
  const result=fetch(url+'term/stream',{method:'POST',headers,duplex:'half',body:chunks()});
  await Promise.race([started.promise,result]);
  try{await change()}finally{gate.resolve()}
  return result;
}

module.exports=async ctx=>{
  const {stream,pty,buf,cwd,until,reject,original,inputId}=ctx;
  const input=cwd+'/typed';
  const code=String.raw`
    process.stdin.setRawMode(true);
    process.stdin.on('data',data=>{
      require('node:fs').appendFileSync('typed',data);
      if(require('node:fs').readFileSync('typed','utf8').includes('END-TEST'))process.exit(0);
    });
    console.log('replacement-ready');
    setTimeout(()=>process.exit(4),35000);`;
  const term=async()=>(await pty('/info')).terms[0];
  const key={...original,inputId,data:'old'};
  const stale=await delayed(ctx,key,async()=>{
    const pid=(await term()).pid;
    await pty('/write',{data:'END-TEST'});
    await until(async()=>(await term()).exited===0);
    a.equal((await term()).pid,pid);
    await pty('/forget',{}); // Exited metadata only.
    await pty('/spawn',{cmd:process.execPath,args:['-e',code],cwd,
      env:{SystemRoot:process.env.SystemRoot},meta:{agent:'codex',sessionId:'sample',spawnedAt:1,cwd}});
    await until(async()=>(await buf()).includes('replacement-ready'));
  });
  await reject(stale,'TERMINAL_CHANGED');
  await reject(await stream(original),'TERMINAL_CHANGED');
  await reject(await stream({...original,inputId}),'TERMINAL_CHANGED');
  await reject(await stream({...original,cols:79,rows:24},true),'TERMINAL_CHANGED');
  const fresh=await term();
  a.notEqual(fresh.startedAt,original.expectedStartedAt);
  const target={...original,expectedStartedAt:fresh.startedAt};
  await reject(await stream({...target,inputId}),'DELIVERY_MISSING');
  const late=await delayed(ctx,{...target,inputId,data:'\r'},()=>pty('/meta',{meta:{sessionId:'replacement'}}));
  await reject(late,'SESSION_CHANGED');
  a.equal((await term()).lastInputAt,0);
  a.equal(fs.existsSync(input),false);
  a.deepEqual([fresh.cols,fresh.rows],[120,32]);
  const bound={...target,expectedSessionId:'replacement'};
  const record=cwd+'/data/workspace-contexts.json';
  fs.mkdirSync(cwd+'/data',{recursive:true});
  fs.writeFileSync(record,JSON.stringify({schemaVersion:1,trustRevision:1,trustedFolders:[],
    sessionFolders:{'term:live':{termGeneration:1,alias:'session:codex:sample'}}}),{flag:'wx'});
  try{
    await reject(await stream({...bound,data:'stale',inputId},true),'INPUT_FAILED');
    a.equal(fs.existsSync(input),false);
  }finally{fs.unlinkSync(record)}
  return bound;
};
