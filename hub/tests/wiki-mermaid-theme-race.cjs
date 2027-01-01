'use strict';
const a=require('node:assert/strict');

module.exports=async({p,host,theme,check})=>{
  for(const fail of [false,true]){
    await theme('light');await check('light');
    // Delay one real SVG after Mermaid has finished drawing it.
    await p.evaluate(fail=>{
      const render=window.mermaid.render;
      window.mermaid.render=async(...args)=>{
        window.mermaid.render=render;
        const result=await window.mermaid.render(...args);
        await new Promise(resolve=>{window.releaseDiagram=resolve});
        if(fail)throw Error('delayed diagram failure');
        return result;
      };
      applyTheme('dark');
    },fail);
    await p.waitForFunction(()=>typeof window.releaseDiagram==='function');
    await theme('light');await check('light');
    if(!fail){await theme('black');await check('dark')}
    const id=await host.locator('svg').getAttribute('id');
    await p.evaluate(async()=>{
      window.releaseDiagram();
      delete window.releaseDiagram;
      await new Promise(requestAnimationFrame);
    });
    a.equal(await host.locator('svg').getAttribute('id'),id);
    a.equal(await host.getAttribute('data-mmd-done'),'1');
    await check(fail?'light':'dark');
  }
};
