module.exports=async(p,t,items)=>{
  const ext=t.extensions.find(e=>items.find(x=>x.extensions.includes(e))===t);
  if(!ext)return {error:'ambiguous',extensions:t.extensions};
  const clear=p.getByText('비우기',{exact:true});
  if(await clear.isVisible())await clear.click();
  await p.getByLabel('원본 파일').setInputFiles({name:'sample.'+ext,mimeType:'application/octet-stream',buffer:Buffer.from('test')});
  const more=p.locator('[data-task=filee]');
  if(await more.isVisible())await more.click();
  else await p.locator('[data-task=quick]').click();
  const msg=p.locator('#view p[aria-live]');
  await msg.filter({hasText:/형식 사용 가능|형식이 없습니다|찾을 수 없습니다/}).waitFor({timeout:45000});
  const select=p.getByLabel('저장 형식',{exact:true});
  const targets=await select.locator('option').count();
  const enabled=await p.getByText('변환하기',{exact:true}).isEnabled();
  return {ext,targets,enabled,note:await msg.innerText(),wide:await select.evaluate(el=>el.getBoundingClientRect().right>innerWidth+2)};
};
