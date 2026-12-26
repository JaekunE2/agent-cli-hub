'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
module.exports=async(page,term)=>{
  const file=path.join(term.cwd,'index.html');
  fs.writeFileSync(file,'<html><head></head><body><button style="height:100%;width:100%" onclick="this.textContent=42">save</button></body></html>',{flag:'wx'});
  await page.waitForFunction(id=>state.terms.some(t=>t.id===id),term.id);
  await page.evaluate(id=>select({kind:'term',id},'split'),term.id);
  await page.locator('#bar [data-dock-toggle="chat"]').click();
  await page.locator('[data-chat-tools]:visible').first().click();
  await page.getByRole('menuitem',{name:'화면 실행 및 검증'}).click();
  await page.check('[name=record]');
  await page.check('[name=keep]');
  try{
    await page.click('[data-start] button');
    const image=page.locator('[data-views] img');
    await image.click();
    await page.getByText('기록한 동작 1개').waitFor();
    await page.getByText('요소 스타일 편집',{exact:true}).click();
    await page.check('[data-pick]');
    await image.click();
    await page.locator('[data-selection] code').waitFor();
    await page.selectOption('[data-style] select','padding');
    await page.click('[data-style] button[type=submit], [data-style] button:not([type])');
    await page.click('[data-save]');
    await page.locator('dialog.hub-confirm[open] [value=ok]').click();
    await page.getByText('HTML에 스타일을 반영했습니다.').waitFor();
    assert.match(fs.readFileSync(file,'utf8'),/padding: 12px/);
    await page.fill('[data-check] input','42');
    await page.click('[data-check] button');
    await page.locator('[data-results] figcaption').filter({hasText:'통과'}).nth(1).waitFor();
    await page.click('[data-op=close]');
    await page.waitForSelector('[data-videos] a');
    console.log('PASS live Hub chat > visual edit > PC/mobile > video');
  }catch(e){
    console.log('preview status',await page.locator('[data-lab-status]').allTextContents());
    throw e;
  }
};
