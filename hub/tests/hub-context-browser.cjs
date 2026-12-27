'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
(async()=>{
  const app = {id:'demo',name:'테스트 앱',type:'report',actions:[]};
  const hub = await fixture({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/apps')return false;
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({apps:[app]}));
    return true;
  });
  const b = await chromium.launch({channel:'chrome',args:['--disable-gpu']});
  try {
    const p = await b.newPage({viewport:{width:1250,height:780}});
    const errors=[];
    p.on('pageerror',e=>{errors.push(e.message); console.log(e.message)});
    p.setDefaultTimeout(3000);
    await p.goto(hub.url);
    await p.waitForFunction(()=>state.terms.length && state.recent.length);
    await p.evaluate(()=>{
      state.projects=[{id:'demo',name:'프로젝트',tasks:[]}];
      state.favs=new Set(['proj:demo','term:2','sid:'+state.recent[0].sessionId]);
      localStorage.setItem('hub.side.allApps','1');
      localStorage.setItem('hub.side.allFavs','1');
      renderSide();
      state.termsTab='favs';
      viewTerms();
    });
    const menu=p.locator('.more-menu');
    async function check(selector,label){

      await p.locator(selector).first().click({button:'right'});
      await menu.getByText(label,{exact:true}).waitFor();
      await p.keyboard.press('Escape');
      await menu.waitFor({state:'detached'});
    }
    await check('.snav-apps-row','앱 목록 열기');
    await check('[data-side-favs] .ssec-hd','즐겨찾기 열기');
    for(const row of ['#side [data-key="project:demo"]','#side [data-key^="recent:"]','#view [data-open-proj]','#view [data-open-term]','#view [data-key^="recent:"]']){
      await check(row,'즐겨찾기 해제');
    }
    await check('#side [data-key="project:demo"]:has(.srow-open) .srow-open','프로젝트 열기');
    await p.evaluate(()=>viewApps());
    await check('.app-tile','앱 열기');
    await p.locator('.app-tile').first().click({button:'right'});
    await menu.getByText('사이드바에 고정').click();
    await check('[data-side-app-chip][data-key="apps:demo"]','사이드바 고정 해제');
    await p.evaluate(()=>{window.result=sessionGroupDialog('이름 변경','기존')});
    await p.locator('dialog input').fill('새 이름');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(()=>window.result),'새 이름');
    await p.evaluate(()=>{window.result=sessionGroupDialog('삭제','기존')});
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(()=>window.result),null);
    assert.deepEqual(errors,[]);
    console.log('context menus OK');
  } finally {await b.close();await hub.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
