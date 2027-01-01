'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const contrast=require('./theme-contrast.cjs');
const themes=['light','dark','black','matrix','neural'];
const dir='dist/qa/themes';
require('./terminal-phase-fixture.cjs')('codex',async({open,show,cli,write})=>{
  const failures=[];
  fs.appendFileSync(cli,JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role:'assistant',content:[{type:'output_text',text:'작업 결과와 변경 파일을 확인했습니다.'}]}})+'\n');
  write('›\r\n? for shortcuts\r\n');
  for(const width of [1280,390]){
    const p=await open(width);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('#hubSplash').waitFor({state:'detached'});
    for(const view of ['home','chat','appearance']){
      if(view==='chat'){
        await show(p,'chat');
        await p.locator('#view [data-chat-prompt]').fill('기존 작업 초안');
      }else await p.evaluate(kind=>select({kind}),view);
      if(view==='appearance')await p.locator('#hubTheme').waitFor({state:'attached'});
      for(const theme of themes){
        await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
        a.equal(await p.getAttribute('html','data-theme'),theme);
        await p.evaluate(()=>document.fonts.ready.then(()=>true));
        await p.waitForTimeout(240);
        const id=[width,view,theme].join('-');
        if(process.env.HUB_THEME_SHOTS==='1'){
          fs.mkdirSync(dir,{recursive:true});
          await p.screenshot({animations:'disabled',path:dir+'/'+id+'.png'});
        }
        const png=await p.screenshot({animations:'disabled',
          style:'* { -webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important }'});
        const {fail,count,min,overflow}=await p.evaluate(contrast,png.toString('base64'));
        console.log(id,count,min,overflow,JSON.stringify(fail));
        if(fail.length||overflow||count<6)failures.push(id);
        if(view==='chat')a.equal(await p.inputValue('#view [data-chat-prompt]'),'기존 작업 초안');
      }
    }
  }
  a.deepEqual(failures,[]);
  console.log('PASS visible text contrast, overflow and draft');
}).catch(e=>{console.error(e);process.exitCode=1});
