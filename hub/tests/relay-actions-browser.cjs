'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
require('./phase-fixture.cjs')(()=>{},async fixture=>{
  const {dir,server,post,errors}=fixture;
  const prior={HUB_DIR:process.env.HUB_DIR,CCD_PORT:process.env.CCD_PORT};
  const pathName='delegation/config';
  const policy=async()=>(await (await server.api(pathName)).json()).config;
  try{
    process.env.HUB_DIR=dir;
    process.env.CCD_PORT=String(server.port);
    for(const theme of ['light','dark','black','neural','matrix'])for(const width of [1280,390]){
      const relay={mode:'confirm',allowedAgents:['codex','claude','agy']};
      const seed={mode:'off',allowedAgents:[],maxCallsPerDay:7,relay};
      assert.equal((await post(pathName,seed)).status,200);
      const app=await require('./relay-actions-app.cjs')(path.join(dir,theme+width),server.port);
      const ctx=await require('./relay-actions-frame.cjs')(fixture,app,width,theme);
      const {page,q}=ctx;
      ctx.policy=policy;
      ctx.fits=async selectors=>{
        for(const s of selectors)assert(await q(s).evaluate(e=>e.clientWidth>0&&e.scrollWidth<=e.clientWidth+1),s);
      };
      ctx.dialog=async(selector,expected,accept=false)=>{
        let message;
        page.once('dialog',d=>{message=d.message();return accept?d.accept():d.dismiss()});
        await ctx.hit(selector);
        assert.match(message,expected);
      };
      for(const screen of ['compose','talk','settings']){
        await require('./relay-actions-'+screen+'.cjs')(ctx);
        console.log('PASS AI Relay',width,theme,screen);
      }
      const saved=await policy();
      assert.deepEqual([saved.mode,saved.allowedAgents,saved.maxCallsPerDay],['off',[],7]);
      assert.equal(app.actions.includes('unexpected'),false);
      assert.equal(page.context().pages().length,1);
      await page.close();
      assert.deepEqual(errors,[]);
    }
  }finally{
    for(const [k,v] of Object.entries(prior))if(v==null)delete process.env[k];else process.env[k]=v;
  }
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,550),e.stack?.match(/relay-actions-[a-z]+\.cjs:\d+/)?.[0]);process.exitCode=1});
