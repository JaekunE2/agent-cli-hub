'use strict';
const a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs'),{gitDir}=require('./structured-candidates-fixture.cjs');
const suites=['record','mix'];
async function test(mode){
  a.ok(suites.includes(mode));
  const calls=[],fixture=require('./candidate-parity-fixture.cjs')(mode,calls);
  await scenario(fixture.seed,async({data,open,server,post})=>{
    for(const width of [1280,390]){
      const {chat,head,git}=data[width];
      const model=JSON.stringify(['local',chat.serverId,chat.account]);
      const writes=[];
      calls.length=0;
      const p=await open(width,null,width===390);
      await p.route(url=>url.pathname==='/api/projects/candidates',r=>{
        if(r.request().method()!=='POST')return r.fallback();
        const b=r.request().postDataJSON();
        if(b.action==='start'&&(!b.candidates?.every(v=>v===model)||b.candidates.length!==2)
          ||b.action==='refine'&&b.agent!==model||!['start','refine','combine','apply'].includes(b.action))return r.abort();
        writes.push(b);
        return r.fallback();
      });
      const keep=()=>{
        a.equal(git('rev-parse','HEAD'),head);
        a.equal(git('status','--porcelain'),'');
        for(const file of ['index.html','design.css'])a.match(git('show','HEAD:web/'+file),/original/);
      };
      const url='projects/candidates?sid='+chat.id;
      const read=async()=>(await (await server.api(url)).json()).run;
      const hit=el=>width===390?el.tap():el.click();
      const ctx={p,mode,model,chat,calls,read,git,keep,writes,hit,width,a,post:b=>post(url,b)};
      try{
        await require('./candidate-parity-start.cjs')(ctx);
        await require('./candidate-parity-'+mode+'.cjs')(ctx);
        a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        console.log('PASS',mode,width,'provider calls',calls.length,'actions',writes.map(b=>b.action).join(','));
      }catch(e){
        console.error('FAIL',mode,width,'actions',writes.map(b=>b.action).join(','));
        throw e;
      }
      await p.close();
    }
    a.deepEqual((await (await server.api('overview')).json()).terms,[]);
  },{gitDir}).finally(fixture.close);
}
(async()=>{
  for(const mode of process.argv[2]?[process.argv[2]]:suites)await test(mode);
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
