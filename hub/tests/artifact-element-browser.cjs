'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const data='<!doctype html><meta charset="utf-8"><style>body{margin:0;height:1800px}button{font-size:16px;width:170px;height:70px}</style>'+
  '<button id="save" data-private="private-attr">변경 저장</button><textarea>private-draft</textarea>';
require('./phase-fixture.cjs')(dir=>{
  const sid=require('node:crypto').randomUUID(),file=path.join(dir,'작업.html');
  fs.writeFileSync(file,data);
  fs.writeFileSync(path.join(dir,'artifacts-store.json'),JSON.stringify({[sid]:{pinned:[{path:file,addedAt:33}],hidden:[]}}));
  return {sid,file};
},async({data:{sid,file},open,server})=>{
  await require('./artifact-element-http.cjs')(server,sid,file,data);
  const q=new URLSearchParams({session:sid,path:file});
  for(const w of [1280,390]){
    const page=await open(w,null,w===390);
    await page.evaluate(({sid,file})=>{
      window.messages=[];
      window.sendAreaReviewInChat=async msg=>window.messages.push(msg);
      return openArtifact(sid,{kind:'html',ext:'html',path:file,name:'작업.html'},undefined,{kind:'recent',id:sid});
    },{sid,file});
    const dialog=page.locator('dialog.artifact-preview');
    await dialog.frameLocator('iframe').locator('#save').waitFor();
    await dialog.locator('[data-av-review]').click();
    const button=dialog.getByRole('button',{name:'요소 지정'});
    if(w===390)await button.tap();else await button.press('Enter');
    const mask=dialog.locator('.review-overlay');
    if(w===390)await mask.tap({position:{x:22,y:22}});else await mask.click({position:{x:22,y:22}});
    await dialog.locator('.review-element-outline').waitFor();
    await dialog.locator('.review-controls textarea').fill('여백 조정 '+w);
    const done=page.waitForResponse(r=>r.url().includes('/api/artifact-reviews?')&&r.request().method()==='POST'&&r.request().postDataJSON().operation==='sent');
    await dialog.locator('.review-controls button.primary').click();
    a.ok((await done).ok());
    const notes=await page.evaluate(()=>window.messages);
    a.equal(notes.length,1);
    a.match(notes[0],/HTML 요소: #save/);
    a.match(notes[0],/변경 저장/);
    a.match(notes[0],/문서 좌표/);
    a.doesNotMatch(notes[0],/private-/);
    await require('./artifact-element-http.cjs').checkHistory(server,q,w);
    a.equal(fs.readFileSync(file,'utf8'),data);
    await page.close();
    console.log('PASS Rust HTML element review and history',w);
  }
}).catch(e=>{console.error(e.name,e.message.split('?')[0].split('\n')[0].slice(0,140),
  e.stack?.match(/artifact-element-\w+\.cjs:\d+/g));process.exitCode=1});
