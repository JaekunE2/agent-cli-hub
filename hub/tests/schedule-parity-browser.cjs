'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
function seed(dir){
  process.env.CCD_USAGE_DIR=dir+'/ai-usage';
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[
    {id:'demo',name:'Demo',cwd:dir,agent:'codex',revision:1,tasks:[],termIds:[]}]}));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\necho unexpected>>"%~dp0ran.txt"\r\nexit /b 1\r\n');
  fs.mkdirSync(dir+'/ai-usage',{recursive:true});
  const accounts=['first','second'].map(id=>({type:'codex',id,label:'Sample '+id,authPath:'unused.json'}));
  fs.writeFileSync(dir+'/ai-usage/accounts.json',JSON.stringify({accounts}));
}
require('./phase-fixture.cjs')(seed,async({open,dir,server})=>{
  const snapshot=async()=>(await (await server.api('schedules')).json());
  const support=(await snapshot()).capabilities;
  a.equal(support.sessionTargets,'live');
  a.deepEqual(support.overlapModes,['skip']);
  a.equal(support.automaticVerification,false);
  a.equal(support.cli.find(c=>c.id==='codex').fallbackAccounts,false);
  for(const [width,theme] of [[1280,'light'],[390,'dark'],[320,'light']]){
    const page=await open(width,p=>p.addInitScript(t=>localStorage.setItem('ach-theme',t),theme),width<500);
    const en=(await page.locator('html').getAttribute('lang'))==='en';
    a.equal(en,process.env.ACH_LANG==='en');
    await page.evaluate(()=>select({kind:'schedules'}));
    const editor=page.locator('.sch-editor'),field=name=>editor.locator('[name='+name+']');
    const save=page.locator('[data-schedule-save]');
    const use=el=>width===1280?el.press('Enter'):el.tap();
    const close=async()=>{await page.keyboard.press('Escape');await editor.waitFor({state:'detached'})};
    const fit=async()=>{
      await editor.evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true})
        .filter(a=>Number.isFinite(a.effect?.getTiming().iterations)).map(a=>a.finished)));
      for(const node of [editor,page.getByRole('dialog')]){
        const box=await node.evaluate(el=>({class:el.className,w:el.clientWidth,scroll:el.scrollWidth,
          overflow:document.documentElement.scrollWidth-innerWidth}));
        a.ok(box.scroll<=box.w&&box.overflow<=0,JSON.stringify(box));
      }
    };
    const ctx={page,editor,use,field,save,close,fit,width,dir,support,en,snapshot};
    await page.locator('[data-schedule-create]:enabled').waitFor();
    a.equal(await page.locator('html').getAttribute('data-theme'),theme);
    await require('./schedule-parity-summary.cjs')(ctx);
    if(width!==320)await require('./schedule-parity-actions.cjs')(ctx);
    a.equal(fs.existsSync(dir+'/ran.txt'),false);
    await page.close();
  }
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
