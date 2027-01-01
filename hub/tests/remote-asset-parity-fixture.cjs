'use strict';
const a=require('node:assert/strict');
module.exports=async test=>require('./phase-fixture.cjs')(()=>{},async({open,server,errors,dir})=>{
  for(const width of [1280,390]){
    const requests=[],bundles=[];
    const p=await open(width,async p=>{
      await p.addInitScript(()=>{
        if(window!==top||location.pathname!=='/')return;
        localStorage.setItem('ach-style','plain');
        history.replaceState(null,'',location.pathname+location.search+'#home');
      });
      p.on('request',r=>requests.push(new URL(r.url())));
      p.on('response',r=>{
        if(/^\/hub-bundle-\d+\.js$/.test(new URL(r.url()).pathname))bundles.push(r);
      });
    },width===390);
    p.setDefaultTimeout(9000);
    await p.waitForFunction(()=>booted&&state.sel.kind==='home');
    const {uiRevision}=await (await server.api('overview')).json();
    a.ok(uiRevision);
    const hits=name=>requests.filter(u=>u.pathname==='/'+name);
    const sizes=await p.evaluate(()=>performance.getEntriesByType('resource')
      .filter(e=>/^\/hub-bundle-\d+\.js$/.test(new URL(e.name).pathname))
      .map(e=>[e.encodedBodySize,e.decodedBodySize]));
    a.ok(sizes.length&&sizes.length===bundles.length);
    for(const r of bundles){
      a.equal(r.status(),200);
      a.equal(r.headers()['content-encoding'],'gzip');
      a.equal(new URL(r.url()).searchParams.get('v'),uiRevision);
    }
    const bytes=sizes.reduce(([a,b],[x,y])=>[a+x,b+y],[0,0]);
    a.ok(sizes.every(([x,y])=>x>0&&x<y));
    await test({p,width,hits,uiRevision,errors,dir});
    a.deepEqual(errors,[]);
    console.log('PASS initial JS bundles, gzip and decoded bytes',width,bundles.length,bytes);
    await p.close();
  }
}).catch(e=>{
  console.error(e.message.split('?')[0].slice(0,240),e.stack?.match(/remote-[\w-]+\.cjs:\d+/g));
  process.exitCode=1;
});
