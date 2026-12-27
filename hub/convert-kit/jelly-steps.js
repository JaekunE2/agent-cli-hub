const fs=require('node:fs/promises'),path=require('node:path');
module.exports=async function steps(page,host,actions,out){
  const controls=host.locator('input:not([type=file]):visible,textarea:visible,select:visible,button:visible,a[download]:visible');
  let saved;
  if(!Array.isArray(actions)||actions.length>50)throw Error('최대 50단계');
  if(Boolean(out)!==(actions.at(-1)?.[0]==='save')||actions.slice(0,-1).some(a=>a[0]==='save'))
    throw Error('저장하려면 --out과 마지막 save 단계를 함께 지정하세요.');
  for(const [op,index,value] of actions){
    if(op==='wait'){
      await host.getByText(String(index),{exact:true}).first().waitFor();
      continue;
    }
    const el=Number.isInteger(index)&&index>=0?controls.nth(index):host.getByText(String(index),{exact:true});
    if(op==='fill')await el.fill(String(value));
    else if(op==='select')await el.selectOption(String(value));
    else if(op==='click')await el.click();
    else if(op==='save'&&out&&!saved){
      const [download]=await Promise.all([page.waitForEvent('download'),el.nth(value??0).click()]);
      const ext=path.extname(download.suggestedFilename()).toLowerCase();
      if(!ext||path.extname(out).toLowerCase()!==ext)throw Error('출력 형식 '+ext);
      const temp=await download.path();
      const {size}=await fs.stat(temp);
      if(!size||size>134217728)throw Error('결과 크기를 확인하세요.');
      await fs.copyFile(temp,out,fs.constants.COPYFILE_EXCL);
      saved={path:path.resolve(out),bytes:size};
    }else throw Error('지원 단계: fill, select, click, wait, save (--out 필요)');
  }
  if(out&&!saved)throw Error('저장 실패');
  if(actions.length&&!saved)await host.evaluate(el=>new Promise(resolve=>{
    const done=()=>{watch.disconnect();clearTimeout(timer);clearTimeout(limit);resolve()};
    let timer=setTimeout(done,550);
    const limit=setTimeout(done,2500);
    const watch=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(done,550)});
    watch.observe(el,{subtree:true,childList:true,characterData:true});
  }));
  const fields=await controls.evaluateAll(els=>els.slice(0,100).map((e,index)=>({
    index,type:e.type||e.tagName,label:(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||e.innerText||e.placeholder||'').slice(0,90),
    options:e.options&&Array.from(e.options,o=>o.value).slice(0,50),
    value:e.tagName==='TEXTAREA'||e.readOnly?e.value.slice(0,600):undefined,
    disabled:e.disabled||undefined
  })));
  return {saved,fields,screen:(await host.innerText()).slice(0,1200)};
};
