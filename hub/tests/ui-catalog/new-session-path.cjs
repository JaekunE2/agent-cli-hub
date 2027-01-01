'use strict';
const a=require('node:assert/strict');
module.exports=async(p,row,act)=>{
 const target=p.locator(row.key);
 await target.waitFor();
 await target.evaluate(async e=>{
  await document.fonts.ready;
  e.scrollIntoView({block:'center',behavior:'instant'});
 });
 const input=p.locator('#nCwd'),typed=row.key==='input#nCwd';
 const folder='D:/demo/한글 경로';
 if(!typed)await p.route('**/api/fs/dirs*',r=>r.fulfill({json:{
  current:'D:/demo',dirs:[{name:'한글 경로',path:folder}]
 }}));
 const result=await act(p);
 if(result.ok){
  if(typed){
   a.equal(await input.inputValue(),'확인');
   await input.fill(folder);
  }else{
   const pick=p.locator('[data-fp-pick]').first();
   if(row.width===390)await pick.tap();else await pick.click();
   await p.locator('#fpPathIn').waitFor({state:'detached'});
  }
  a.equal(await input.inputValue(),folder);
  result.events.push(typed?'path-filled':'path-picked');
 }
 return result;
};
