'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  page.on('pageerror',e=>console.log(e.name,e.stack?.match(/[\w-]+\.js:\d+:\d+/g)?.slice(0,4)));
  const opts={timeout:25000};
  const card=await page.evaluate(()=>chatWorkCardHTML({id:'test',gitSnapshot:true,checks:[],
    files:[{path:'src/a',added:4,removed:2},{path:'src/b',added:3,removed:0}]},false));
  assert.ok(card.includes('작업 중 Git 변경')&&card.includes('+7</b> <b>−2'));
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>select({kind:'term',id:String(state.terms.find(t=>t.exited===null&&t.agent==='codex'&&t.cwd?.endsWith('operator'))?.id)},'chat',true));
    const open=async (name,button)=>{
      if(width===390){
        await page.locator('[data-session-views]').click(opts);
        await page.getByRole('menuitem',{name,exact:true}).click(opts);
      }else await page.locator(button).click(opts);
    };
    await open('Git 변경 검토','[data-session-git-open]');
    await page.locator('[data-git-panel] [data-gr-refresh]').waitFor(opts);
    await page.keyboard.press('Escape');
    await open('코드 구조','[data-pv-side="floorplan"]');
    await page.locator(width===390?'#standaloneFloorplanHost #fmRescan':'.chat-pv-pane #fmRescan').waitFor(opts);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(width,'Git and code structure OK');
  }
};