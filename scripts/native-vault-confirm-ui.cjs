'use strict';
const a=require('node:assert/strict');
async function main(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.abort());
    p.setDefaultTimeout(1800);
    await p.setContent('<main id="view"></main>');
    await p.evaluate(()=>{
      Object.assign(window,{$:(s,d=document)=>d.querySelector(s),$$:(s,d=document)=>[...d.querySelectorAll(s)],
        IS_REMOTE:false,state:{sel:{tab:'mcp'}},viewGen:1,setBar(){},systemTopHTML:()=>'',esc:s=>String(s??''),
        replaceTabbedContent:(el,html)=>{el.innerHTML=html},agentIcon:()=>'',uiLocale:()=>'ko-KR',UI_ICO:{},calls:[],toast:()=>calls.push('error'),
        api:async(url,{body}={})=>{
          if(!body)return {mcpCheckPreview:previewOn,mcps:[{name:'mock',enabled:true,targets:['codex']}]};
          calls.push(url.split('/').pop());
          if(body.preview)return {preview:{label:'Node.js',proof:'revision'}};
          if(previewOn&&(!body.confirmed||body.proof!=='revision'))throw Error('missing proof');
          return {check:{ok:true,at:Date.now()}};
        },confirmHubMessage:async msg=>{calls.push(msg.includes('Node.js')?'label':'ask');return approved;}});
    });
    await p.addScriptTag({path:'hub/public/vault.js'});
    for(const [w,preview,yes,actions] of [[360,true,false,['preview','label']],
      [1280,true,true,['preview','label','check']],[360,false,true,['ask','check']]]){
      await p.setViewportSize({width:w,height:720});
      await p.evaluate(async([v,y])=>{window.previewOn=v;window.approved=y;calls.length=0;await viewVault()},[preview,yes]);
      const button=p.locator('[data-v-check]');
      a.equal(await button.count(),1,(await p.locator('#vaultBody').innerText()).slice(0,100));
      await button.click();
      await p.waitForFunction(()=>document.querySelector('[data-v-check]')?.disabled===false);
      a.deepEqual(await p.evaluate(()=>calls),actions);
      if(yes)a.match(await p.locator('#vaultBody').innerText(),/연결 확인/);
    }
    await require('./native-structured-harness-ui.cjs')(p);
    await require('./native-structured-settings-ui.cjs')(p);
    a.deepEqual(errors,[]);
    console.log('PASS mobile and desktop tool policy and MCP/harness preview, keyboard, cancel, proof, legacy');
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
