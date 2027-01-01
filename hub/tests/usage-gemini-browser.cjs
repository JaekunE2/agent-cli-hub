'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(()=>{},async({open,dir})=>{
  for(const width of [1280,390]){
    const mock=require('./usage-gemini-fixture.cjs')(),touch=width===390;
    const p=await open(width,mock.setup,touch);
    await p.evaluate(async()=>{
      state.features.agy=true;
      state.agyQuota={};
      await refreshUsage(false);
      await select({kind:'usage'});
    });
    await p.waitForFunction(()=>state.agySwapAccounts?.length===2);
    const use=node=>touch?node.tap():node.press('Enter');
    const filter=k=>touch?p.selectOption('#uFilter',k):use(p.locator('[data-ufilt='+k+']'));
    await require('./usage-gemini-views.cjs')(p,use,filter);
    await use(p.locator('#uAddAccount'));
    await p.locator('#acCodex').waitFor();
    a.equal(await p.inputValue('#acProvider'),'codex');
    a.ok(await p.locator('#acProvider').evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
    await p.keyboard.press('Escape');
    await p.locator('#acBody').waitFor({state:'detached'});
    await use(p.locator('#uAccounts'));
    await p.locator('#acBody [data-ac-agyswap]').waitFor();
    const accounts=p.locator('#acBody .swrow');
    a.equal(await accounts.count(),3);
    a.match(await accounts.filter({hasText:'Nova'}).innerText(),/Google AI Pro/);
    a.match(await accounts.filter({hasText:'Orbit'}).innerText(),/Google AI Plus/);
    a.match(await accounts.filter({hasText:'Studio API'}).innerText(),/Gemini API/);
    await p.keyboard.press('Escape');
    await p.locator('#acBody').waitFor({state:'detached'});
    await require('./usage-gemini-launch.cjs')(p,mock,dir);
    await require('./usage-gemini-refresh.cjs')(p,mock,use);
    await require('./usage-gemini-remote.cjs')(p,mock,use,filter,dir);
    const sizes=await p.evaluate(()=>{
      const row={provider:'Gemini',type:'gemini',ok:true,label:'label@example.invalid'};
      const ok={...row,email:row.label},failed={...row,ok:false};
      const count=(...list)=>dedupeUsageAccounts(list.map((v,id)=>({...v,id}))).length;
      return [count(row,row),count(row,ok),count(failed,ok),count({...failed,label:'Name <'+row.label+'>'},ok),
        count(ok,{...ok,email:'other@example.invalid'}),count(ok,{...ok,provider:'Claude'}),
        count({...ok,organizationId:'org1'},{...ok,organizationId:'org2'}),
        count({...ok,plan:'Pro'},{...ok,plan:'Plus'}),count({...ok,plan:'Pro'},{...ok,plan:'ChatGPT PRO'})];
    });
    a.deepEqual(sizes,[2,2,1,2,2,2,2,2,1]);
    a.deepEqual(mock.unexpected,[]);
    await p.close();
    console.log('PASS Gemini API, AGY logins, delayed quota, read-only relay cards and identity',width);
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
