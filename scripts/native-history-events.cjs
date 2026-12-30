'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const wait=require('node:timers/promises').setTimeout;
module.exports=async({h,get,id,msg,cli,cwd})=>{
  const abort=new AbortController(),frames=[];
  const res=await h.api('events',{signal:abort.signal});
  assert.equal(res.status,200);
  const pump=(async()=>{
    let text='';
    for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
      const parts=(text+chunk).replaceAll('\r','').split('\n\n');
      text=parts.pop();
      for(const block of parts){
        const m=block.match(/^event: (.+)\ndata: (.+)$/);
        if(m)frames.push([m[1],JSON.parse(m[2])]);
      }
    }
  })().catch(e=>{if(e.name!=='AbortError')throw e});
  const seen=name=>frames.filter(([k])=>k===name).map(([,v])=>v);
  const next=async(name,ms=3000)=>{
    const end=Date.now()+ms;
    while(!seen(name).length&&Date.now()<end)await wait(30);
    assert(seen(name).length,name);return seen(name)[0];
  };
  try{
    assert.equal((await next('ready')).transcript,true);
    const work=cwd+'/changes';fs.mkdirSync(work);
    require('node:child_process').execFileSync('git',['init','--quiet',work],{windowsHide:true});
    await get('git/review?summary=1&cwd='+encodeURIComponent(work));
    fs.writeFileSync(work+'/test.txt','modified');
    fs.writeFileSync(cwd+'/gpu-queue-'+h.port+'.json','{}');
    const q='transcript?id='+id(1);
    const initial=await get(q);
    fs.appendFileSync(cli,msg('sensitive-body'));
    const other=await get(q);
    assert.notEqual(initial.etag,other.etag);
    assert.deepEqual(await next('transcript'),{sessionId:id(1)});
    await next('gpu',5500);
    const git=await next('git',9500);
    assert.equal(require('node:path').resolve(git.cwd),require('node:path').resolve(work));
    assert.equal(seen('transcript').length,1);
    assert(!JSON.stringify(frames).includes('sensitive-body'));
    console.log('PASS local events, second reader, no transcript replay, queue and scoped Git events');
  }finally{abort.abort();await pump}
};
