const assert=require('node:assert/strict');
module.exports=async page=>{
  const result=await page.evaluate(async()=>{
    const q=['? 사용할 화면을 골라 주세요','• 전체 화면','• 특정 창'];
    const menu=[q[0],'› '+q[1],q[2],'Enter to select · Esc to skip'];
    const read=(lines,needsInput=false)=>activeChatPrompt({ok:true,inputLines:lines,needsInput},null,'codex');
    const active=read(menu);
    const stale=[
      [...q,'• 답변을 마쳤습니다','• Hook failed','  └ hook exited with code 1'],
      [...q,'• 답변을 마쳤습니다','› Ask Codex to do anything'],
      [...q,'◦ Working (3s • esc to interrupt)'],
      [...q,'  › 후속 메시지'],[...q,'esc again to edit previous message'],q
    ];
    let reads=0,unchanged=0,error='';
    await confirmChatSkip(active.key,()=>++reads===1?active.key:undefined);
    try {await confirmChatSkip(active.key,()=>{unchanged++;return active.key})}
    catch(e){error=e.message}
    return [
      stale.every(lines=>!read(lines)),
      read(q,true)?.choices.length,
      read([...q,'Esc to skip'])?.choices.length,
      active.choices.length,active.selectedIndex,
      read(['Do you want to continue?','› 1. Yes','2. No','Enter to confirm'])?.choices.length,
      reads,unchanged,error.includes('아직 열려')
    ];
  });
  console.log('skip tests',JSON.stringify(result));
  assert.deepEqual(result,[true,2,2,2,0,2,2,3,true]);
};