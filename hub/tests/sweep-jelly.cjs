module.exports=async(p,t)=>{
  const back=p.getByText('전체 도구',{exact:true});
  if(await back.isVisible())await back.click();
  const f=p.frameLocator('#view iframe[title="Open Jellykit"]');
  await f.getByLabel('도구 검색').fill(t.id);
  const button=f.locator('[data-tool="'+t.id+'"]');
  await button.click();
  const host=f.locator('main section[data-tool]').first();
  await host.waitFor();
  const node=await host.elementHandle();
  await (await node.ownerFrame()).waitForFunction(el=>el.querySelector('button,input,textarea,select,canvas,[contenteditable]')||el.innerText.length>80,node,{timeout:4500});
  const interaction=process.env.SWEEP_INTERACT?await require('./sweep-interact.cjs')(host,t):{};
  if(interaction.action==='pdf'){
    await host.page().waitForTimeout(1200);
    await host.locator('button,input,textarea,select,canvas').first().waitFor({state:'attached'});
  }
  return {...interaction,...await host.evaluate(el=>({
    actual:el.dataset.tool,controls:el.querySelectorAll('button,input,textarea,select,canvas,[contenteditable]').length,
    file:!!el.querySelector('input[type=file]'),wide:document.documentElement.scrollWidth>innerWidth+2,
    visible:el.clientHeight>0&&el.clientWidth>0&&!document.querySelector('body>header')?.offsetHeight,
    failure:/something went wrong|application error|failed to load/i.test(el.innerText)
  }))};
};
