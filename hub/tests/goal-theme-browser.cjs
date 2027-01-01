'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const run=require('./terminal-phase-fixture.cjs');
run('codex',async({open,show,cli,write})=>{
  const pages=[];
  let t=Date.now();
  const goal=status=>{
    const payload={type:'thread_goal_updated',goal:{status,percent:status==='active'?42:undefined,objective:'세션 목표 · 기존 기능을 유지하며 새 작업의 동작과 표시를 검증합니다. '.repeat(8)}};
    fs.appendFileSync(cli,JSON.stringify({type:'event_msg',timestamp:new Date(t+=100).toISOString(),payload})+'\n');
    write('›\r\n? for shortcuts\r\n');
  };
  goal('active');
  for(const width of [1280,390]){
    const p=await open(width);
    await p.emulateMedia({reducedMotion:'reduce'});
    await show(p,'chat');
    pages.push([p,width]);
  }
  for(const [status,name] of Object.entries({active:'active',paused:'paused',blocked:'confirm',failed:'failed',complete:'done'})){
    if(status!=='active')goal(status);
    for(const [p,width] of pages){
      const bar=p.locator('.goal-bar[data-goal-status="'+name+'"]');
      await bar.waitFor();
      if (status==='active'||status==='complete') a.equal(await bar.locator('progress').evaluate(e=>e.hidden?null:e.value),status==='active'?42:100);
      const ratios={};
      for(const theme of ['light','dark','black','matrix','neural']){
        await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
        const shot=await bar.screenshot({animations:'disabled'});
        if(process.env.HUB_GOAL_SHOTS==='1'){
          fs.mkdirSync('dist/qa/goal',{recursive:true});
          fs.writeFileSync('dist/qa/goal/'+width+'-'+name+'-'+theme+'.png',shot);
        }
        const {min,overflow,fail}=await bar.evaluate(require('./goal-contrast.cjs'));
        a.equal(overflow,0,theme+' '+width+' '+name);
        ratios[theme]=min;
        if(fail.length) console.log('low contrast',width,name,theme,fail);
      }
      console.log(width,name,JSON.stringify(ratios));
      a.ok(Object.values(ratios).every(n=>n>=4.5));
    }
  }
  console.log('PASS goal status, five themes, two widths');
}).catch(e=>{console.error(e);process.exitCode=1});
