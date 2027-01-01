'use strict';
const a=require('node:assert/strict');
const {seed}=require('./wiki-components-fixture.cjs');
require('./phase-fixture.cjs')(seed,async({open,errors})=>{
 for(const [width,height] of [[320,568],[390,500],[1280,500]]){
  const p=await open(width,page=>page.emulateMedia({reducedMotion:'reduce'}),width<680);
  await p.setViewportSize({width,height});
  const q=s=>p.locator(s),hit=s=>width<680?q(s).tap():q(s).press('Enter');
  await p.evaluate(async()=>{
   (await import('/group-wiki.js')).showWiki({id:'team',name:'작은 화면'},document.body);
  });
  const fit=async(name,controls)=>{
   await p.waitForFunction(()=>document.querySelector('link[data-wiki-style]')?.sheet);
   const faults=await p.evaluate(selectors=>{
    const errors=[];
    for(const item of document.querySelectorAll('.wiki-layout,.wiki-page,.wk-editor,.wiki-controls,.wiki-tools,.drw-foot')){
     if(item.scrollWidth>item.clientWidth+1)errors.push(item.className);
    }
    for(const el of document.querySelectorAll(selectors)){
     el.scrollIntoView({block:'center'});
     const {x,y,width,height}=el.getBoundingClientRect();
     if(!el.contains(document.elementFromPoint(x+width/2,y+height/2)))errors.push(el.tagName+el.innerText);
    }
    return errors;
   },controls);
   if(process.env.HUB_THEME_SHOTS==='1')await p.screenshot({
    path:'dist/qa/astra-wiki/'+width+'x'+height+'-'+name+'.png',animations:'disabled'});
   a.deepEqual(faults,[],name+' '+width+' '+faults);
  };
  await hit('[data-add]');
  await q('[data-title]').fill('자료 검토 '+width);
  const field=q('.wk-editor textarea');
  await field.fill('첫 문장\n'.repeat(45));
  await fit('body','.wk-editor textarea,[data-note-save]');
  await hit('[data-more]');
  await fit('options','.wk-options :is(select,button:not([hidden]))');
  await hit('[data-style]');
  await fit('tools','.wiki-tools button');
  await p.keyboard.press('Escape');
  await hit('[data-insert]');
  await fit('insert','.wk-menu input,.wk-menu button');
  await p.keyboard.press('Escape');
  await q('.wk-menu').waitFor({state:'detached'});
  await hit('[data-note-save]');
  await q('.group-note-status').getByText('저장됨').waitFor();
  a.equal(await q('.wiki-heading h2').textContent(),'자료 검토 '+width);
  a.deepEqual(errors,[]);
  console.log('PASS',width,height);
  await p.close();
 }
}).catch(e=>{console.error(e.message.split('Call log')[0].split('?')[0]);process.exitCode=1});
