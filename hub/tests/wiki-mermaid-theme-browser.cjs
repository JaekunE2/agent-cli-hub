'use strict';
const a=require('node:assert/strict');
const contrast=(x,y)=>(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
function luminance(color){
  const [r,g,b]=color.match(/\d+/g).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return r*.2126+g*.7152+b*.0722;
}
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
require('./phase-fixture.cjs')(require('./wiki-components-fixture.cjs').seed,async({open})=>{
  for(const width of [390,1280]){
    const p=await open(width,page=>page.emulateMedia({colorScheme:'light'}),width===390);
    await p.evaluate(async()=>{
      applyTheme('neural');
      (await import('/group-wiki.js')).showWiki({id:'team',name:'Wiki'},document.body);
    });
    const code='flowchart TD\n A[검사] --> B[완료]';
    await p.locator('[data-note-mode]').click();
    await p.locator('textarea.group-note-editor').fill('```mermaid\n'+code+'\n```');
    await p.locator('[data-preview]').click();
    const host=p.locator('.mermaid-host');
    const theme=t=>p.evaluate(t=>applyTheme(t),t);
    const check=async(t,count=1)=>{
      await p.locator('.mermaid-host[data-mmd-done="1"][data-mmd-appearance^="'+t+':"] svg')
        .nth(count-1).waitFor({state:'attached',timeout:20000});
      a.equal(await p.locator('[data-edit-diagram]').count(),count);
      for(const h of await host.all()){
        a.equal(await h.getAttribute('data-mermaid-src'),code);
        const [fill,text,line]=(await h.evaluate(el=>[
          getComputedStyle(el.querySelector('.node rect')).fill,
          getComputedStyle(el.querySelector('.nodeLabel')).color,
          getComputedStyle(el.querySelector('.flowchart-link')).stroke
        ])).map(luminance);
        a.equal(fill<.18,t==='dark');
        a.ok(contrast(fill,text)>=4.5&&contrast(fill,line)>=3);
      }
    };
    await check('dark');
    for(const mode of ['black','dark','matrix','neural']){
      await theme('light');await check('light');
      await theme(mode);await check('dark');
    }
    await theme('system');await check('light');
    await p.emulateMedia({colorScheme:'dark'});await check('dark');
    await theme('light');await check('light');
    await p.locator('[data-preview-code]').click();
    await check('light',2);
    await theme('neural');await check('dark',2);
    await p.locator('#pvmClose').click();
    await p.locator('#pvmBody').waitFor({state:'detached'});
    await require('./wiki-mermaid-theme-race.cjs')({p,host,theme,check});
    console.log('PASS',width,'Mermaid 5 themes, system, preview, stale SVG and error');
  }
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-mermaid-theme-[\w-]+\.cjs:\d+/g));process.exitCode=1});
