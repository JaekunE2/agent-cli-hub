'use strict';
const path=require('node:path'),a=require('node:assert/strict');
async function check(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  const dir=path.resolve(__dirname,'../hub/public');
  try{
    const page=await browser.newPage({serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.abort());
    page.setDefaultTimeout(4000);
    for(const file of ['styles','components','projects','mobile-layout'])
      await page.addStyleTag({path:path.join(dir,file+'.css')});
    for(const mod of ['project-terminals','project-forms','project-time-rows'])
      await page.addScriptTag({path:path.join(dir,mod+'.js')});
    await page.evaluate(()=>Object.assign(window,{
      state:{sel:{}},esc:s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;'),
      calls:[],toast(){},refreshProjects(){},api:async(route,{body})=>{
        calls.push(body);
        if(body.confirmMerge)return {integrated:true};
        const row={id:'extra',title:'<img>'+'추가'.repeat(70),mergeCommit:'c'.repeat(40)};
        const batch=body.mergeTaskIds;
        return {confirmMerge:batch?'batch':'confirmed',mergeCandidates:[row],preview:{
          batch:batch?[{id:'t',title:'첫 카드',mergeCommit:'b'.repeat(40)},row]:undefined,branch:'feature/'+'x'.repeat(88),head:'a'.repeat(40),
          commit:'b'.repeat(40),files:['<img>','src/'+'한'.repeat(90)],fileCount:2,ready:true,testCount:1}}
      }
    })&&true);
    const timing=await page.evaluate(()=>{
      window.fmtPlanElapsed=String;
      return projectTaskTimingHTML({timeline:[{at:1,phase:'done'}],
        testTimes:{integrationDiff:{startedAt:2,finishedAt:4,ran:true,ok:true}}});
    });
    a.ok(timing.includes('통합 변경 검사 (git diff --check) · 통과')&&!timing.includes('통합 테스트'));
    const open=()=>page.evaluate(()=>requestProjectReview({id:'p'},{id:'t',reviewStatus:'merge-blocked'}));
    for(const width of [360,1280]){
      await page.setViewportSize({width,height:660});
      await open();
      const d=page.locator('dialog[open]');
      a.equal(await d.locator('img').count(),0);
      a.equal(await d.getByText(/기존 동작 검증 1건/).count(),1);
      a.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth));
      await page.keyboard.press('Escape');
      await d.waitFor({state:'hidden'});
      a.equal(await page.evaluate(()=>calls.filter(c=>c.confirmMerge).length),0);
      await open();
      await d.locator('.primary').click();
      await d.waitFor({state:'hidden'});
      a.deepEqual(await page.evaluate(()=>calls.splice(0).map(c=>c.confirmMerge||'')),['','','confirmed']);
      await open();
      await d.locator('summary').click();
      await d.locator('[name=merge]').focus();await page.keyboard.press('Space');
      a.equal(await d.locator('.primary').textContent(),'2개 미리보기');
      a.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth));
      await d.locator('.primary').click();
      await d.getByText('2개 작업 반영',{exact:true}).waitFor();
      a.equal(await d.locator('img').count(),0);
      a.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth));
      a.deepEqual(await page.evaluate(()=>calls.at(-1).mergeTaskIds),['t','extra']);
      a.equal(await page.evaluate(()=>calls.filter(c=>c.confirmMerge).length),0);
      await d.locator('.primary').click();
      await d.waitFor({state:'hidden'});
      a.deepEqual(await page.evaluate(()=>calls.splice(0).map(c=>c.confirmMerge||'')),['','','batch']);
      await require('./native-project-merge-ui-resolution.cjs')(page,d,open);
    }
    a.deepEqual(errors,[]);
    console.log('PASS project merge confirmation: mobile, desktop, escaped names, cancel and explicit single/batch/resolution consent');
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e.message);process.exitCode=1});
