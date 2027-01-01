'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const seed=require('./astra-shared-fixture.cjs'),contrast=require('./theme-contrast.cjs');
const folder='dist/qa/astra-shared';
require('./phase-fixture.cjs')(seed,async({open,data,post})=>{
  const list=async()=> (await post('shared-library',{action:'list'})).json();
  for(const width of [1280,390]){
    let external=0;
    const p=await open(width,async page=>{
      page.on('request',r=>{
        const u=new URL(r.url());
        if(/^https?:$/.test(u.protocol)&&u.hostname!=='127.0.0.1')external++;
      });
      await seed.isolate(page,data.parent);
    },width===390);
    await p.emulateMedia({reducedMotion:'reduce'});
    const q=s=>p.locator(s),key=k=>p.keyboard.press(k);
    const act=el=>width===390?el.tap():el.click();
    const button=name=>p.getByRole('button',{name,exact:true}).last();
    await q('#hubSplash').waitFor({state:'detached'});
    a.equal(await q('link[data-wiki-style]').count(),0);
    async function themes(view){
      for(const theme of ['light','dark','black','neural','matrix']){
        await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
        a.equal(await p.getAttribute('html','data-theme'),theme);
        await p.evaluate(()=>document.fonts.ready.then(()=>true));
        await p.waitForTimeout(220);
        const id=[width,view,theme].join('-');
        if(process.env.HUB_THEME_SHOTS==='1'){
          fs.mkdirSync(folder,{recursive:true});
          await p.screenshot({animations:'disabled',path:folder+'/'+id+'.png',mask:[q('.mw-settings>p:visible')],
            maskColor:await p.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--panel2').trim())});
        }
        const png=await p.screenshot({animations:'disabled',
          style:'*{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}'});
        const {count,min,overflow,fail}=await p.evaluate(contrast,png.toString('base64'));
        const spill=await q('.drw-body,.mw-grid,.mw-grid>div,.mw-links,.mw-settings,.shared-reading').evaluateAll(
          els=>Math.max(...els.map(el=>el.scrollWidth-el.clientWidth)));
        console.log(id,count,min,overflow,spill,JSON.stringify(fail));
        a.ok(count>=5&&!overflow&&!spill&&!fail.length,id);
      }
    }
    const ctx={p,width,q,key,act,button,themes,data,list,confirm:yes=>act(q('.hub-confirm [value='+(yes?'ok':'cancel')+']'))};
    await require('./astra-shared-reader.cjs')(ctx);
    await require('./astra-shared-settings.cjs')(ctx);
    await require('./astra-shared-write.cjs')(ctx);
    await require('./astra-shared-work.cjs')(ctx);
    await require('./astra-shared-memory.cjs')(ctx);
    a.equal(await q('link[data-wiki-style]').count(),1);
    a.equal(external,0);
    console.log('PASS shared wiki',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
