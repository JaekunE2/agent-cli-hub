'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
module.exports=async({host,get,key,cwd})=>{
  const win=process.argv.includes('--window-only');
  const folder=win?(await require('./native-git-sample.cjs')({host,key,cwd},true)).dir:cwd;
  const saved=await host.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({name:'Hub fixture',cwd:folder,agent:'codex',account:'fixture-owner',termIds:[],
      tasks:[{id:'first',title:'작업 화면 전환',stage:'planned',after:[],detail:'',writePaths:[]}]})});
  assert.equal(saved.status,200);
  const {project:{id}}=await saved.json();
  const sid=await require('./native-surface-goal.cjs')({host,key,cwd});
  if(win)return require('./native-dev-window.cjs')({host,cwd});
  await require('./native-surface-api.cjs')({get,host,cwd,id,key});
  const browser=await chromium.launch({args:['--disable-gpu']});
  async function check(mode){
    const relay=mode==='relay',mobile=mode!=='desktop';
    const base=relay?'https://example.test/h/chb-ui-test/':'http://127.0.0.1:'+host.port+'/';
    const {tab,problems}=await require('./native-surface-browser.cjs')({browser,base,relay,mobile,mode,get});
    try{
      await tab.goto(base+(relay?'':'?t='+key),{timeout:15000});
      await tab.waitForFunction(()=>typeof openProject==='function'&&document.querySelector('#view')?.childElementCount,null,{timeout:6000});
      if(mode==='pwa'){
        await tab.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:6000});
        const standalone=await tab.evaluate(async()=> (await (await fetch('/manifest.json')).json()).display);
        assert.equal(standalone,'standalone');
        await tab.reload({timeout:12000});
        assert.equal(await tab.evaluate(()=>new URL(navigator.serviceWorker.controller.scriptURL).pathname),'/plugins/mobile-web/sw.js');
      }
      await tab.evaluate(id=>openProject(id,'board'),id);
      await tab.locator('#view [data-edit="first"]').first().click({timeout:4500});
      await tab.locator('[data-drw-stage="planned"]').first().waitFor({timeout:3000});
      assert.equal(await tab.evaluate(()=>state.projects[0].tasks[0].detail),'기기 간 변경');
      await tab.waitForFunction(()=>document.body.textContent.includes('이전 대화이전 대화'),null,{timeout:5000});
      if(mode==='pwa')await require('./native-pwa-share.cjs')(tab,cwd);
      await require('./native-smart-meter.cjs')(tab,base+'?open=session:'+sid+'&tab=chat');
      assert.deepEqual([...problems],[]);
    }finally{
      console.log(mode,Array.from(problems).join(', ')||'OK');
      await tab.context().close();
    }
  }
  try{
    const results=await Promise.allSettled(['desktop','relay'].map(check));
    await check('pwa');
    for(const r of results)if(r.status==='rejected')throw r.reason;
  }finally{await browser.close()}
};
