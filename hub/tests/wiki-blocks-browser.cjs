'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await browser.newPage({serviceWorkers:'block'}),errors=[];
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.location().url+' '+m.text())});
  let home,expected;
  await p.route(/\/api\/(session-groups\/wiki|project-wiki)\?/,r=>{
    if(r.request().method()==='POST')home={...home,...r.request().postDataJSON()};
    return r.fulfill({json:{pages:[home],selected:'home'}});
  });
  await p.route('**/api/wiki-media*',r=>r.request().method()==='POST'?
   r.fulfill({json:{id:'a'.repeat(64),type:'image/png'}}):
   r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')}));
  for(const width of [1280,390])for(const kind of ['group','project','shared']){
   home={title:'Test',id:'home',body:'',updatedAt:1};
   await p.setViewportSize({width,height:844});
   await p.goto(app.url);await p.waitForFunction(()=>booted);
   await p.evaluate(async k=>{
    if(k==='shared')return sharedEditor(async(action,data)=>{
      if(action==='save')window.testWikiDoc=data;
      return {pages:[],id:'concepts/Test.md'};
    },()=>sharedReader(document.body,window.testWikiDoc,new Map(),()=>{}),null,{title:'Test'});
    (await import('/group-wiki.js')).showWiki({id:'a',name:'Test'},document.body,k==='project');
   },kind);
   if(kind!=='shared')await p.click('[data-note-mode]');
   const field=p.locator('.wk-editor textarea');
   await field.focus();
   await p.keyboard.press('/');
   await p.getByRole('button',{name:/체크리스트/}).click();
   await p.keyboard.insertText('할일');
   await field.press('End');
   await field.press('Enter');
   await p.keyboard.insertText('할일');
   const checks=p.locator('.wk-checks .wk-check');
   await checks.nth(1).click();
   assert.equal(await field.inputValue(),'- [ ] 할일\n- [x] 할일');
   await p.keyboard.press('Space');
   assert.equal(await field.inputValue(),'- [ ] 할일\n- [ ] 할일');
   await field.fill('```\n- [ ] 예시\n```\n- [ ] 테스트\n- [x] 테스트');
   assert.equal(await checks.count(),2);
   await p.click('.wk-editor [data-preview]');
   const preview=p.locator('.wiki-preview .wk-check');
   await preview.first().click();
   assert.equal(await field.inputValue(),'```\n- [ ] 예시\n```\n- [x] 테스트\n- [x] 테스트');
   await p.click('.wk-editor [data-preview]');
   if(kind!=='shared'){
     await p.click('[data-note-save]');
     await p.locator('article.group-note-preview .wk-check').last().click();
     await p.waitForFunction(()=>document.querySelector('article.group-note-preview .wk-check:last-of-type')&&!document.querySelector('.wiki-layout').inert);
     await p.click('[data-note-mode]');
     assert.equal(await field.inputValue(),'```\n- [ ] 예시\n```\n- [x] 테스트\n- [ ] 테스트');
   }
   await field.fill('');
   await p.keyboard.press('Tab');await field.focus();
   await p.click('[data-insert]');
   await p.fill('.wk-menu input','빈 문서 서식');
   await p.keyboard.press('Enter');
   await p.getByRole('button',{name:'회의록'}).click();
   assert.match(await field.inputValue(),/참석자/);
   await field.fill('선택');
   await field.selectText();await p.click('.wiki-tools [data-cmd=bold]');
   assert.equal(await field.inputValue(),'**선택**');
   assert.equal(await p.locator('[data-history],[data-recover],[data-bin],[data-undo-delete],[data-draft],[data-import]').count(),0);
   if(kind!=='shared'){
     await p.click('[data-note-mode]');
     await p.click('.hub-confirm [value=cancel]');
     assert.equal(await field.inputValue(),'**선택**');
   }
   await field.fill('');
   await field.focus();
   await p.keyboard.press('/');
   await p.waitForSelector('.wk-menu input');
   await p.keyboard.press('Escape');
   await p.waitForSelector('.wk-menu',{state:'detached'});
   await field.focus();
   await p.keyboard.press('/');
   const input=p.locator('.wk-menu input');
   await input.waitFor();
   const menu=await p.locator('.wk-items button').allTextContents();
   expected??=menu;assert.deepEqual(menu,expected);
   await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowUp');
   assert.equal(menu.length,8);
   await p.getByRole('button',{name:'모든 블록 보기'}).click();
   assert.equal(await p.locator('.wk-items button').count(),35);
   await input.fill('제목 1');await p.keyboard.press('Enter');
   await p.keyboard.insertText('테스트');
   assert.equal(await field.inputValue(),'# 테스트');
   await p.keyboard.press('Enter');await p.click('[data-insert]');
   await input.fill('표');await p.keyboard.press('Enter');
   assert.match(await field.inputValue(),/\| 항목/);
   await field.press('Control+End');await field.press('Enter');
   await field.evaluate(t=>{
     const dt=new DataTransfer();dt.items.add(new File(['fake'],'demo.png',{type:'image/png'}));
     t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,cancelable:true,bubbles:true}));
   });
   await p.click('.wk-tray button');
   await p.locator('.wk-menu select').first().selectOption({label:'50%'});
   await p.fill('.wk-menu form input','캡션');
   await p.click('.wk-menu [value=apply]');
   await p.click('.wk-editor [data-preview]');
   await p.waitForSelector('.wiki-preview table');
   await p.waitForSelector('.wiki-preview figure img');
   assert.equal(await p.locator('.wiki-preview figcaption').innerText(),'캡션');
   assert.equal(await p.locator('.wiki-preview figure').evaluate(f=>f.style.width),'50%');
   await p.click('.wiki-preview figure button');await p.keyboard.press('Escape');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(kind!=='shared'){
     await p.click('[data-note-save]');
     await p.waitForSelector('article.group-note-preview figure img');
   }
   if(kind==='shared'){
     await p.click('.wk-editor [data-preview]');
     await field.fill('첫 문단\n\n두 번째');
     await field.press('Control+End');
     await p.click('[data-insert]');
     await input.fill('위로 이동');await input.press('Enter');
     assert.equal(await field.inputValue(),'두 번째\n\n첫 문단');
     await field.fill('');
     await p.click('[data-more]');await p.selectOption('[data-format]','html');
     const rich=p.locator('.wiki-rich');
     await rich.focus();
     await p.click('[data-insert]');
     await input.fill('체크리스트');await input.press('Enter');
     await rich.locator('.wk-check').click();
     assert.match(await field.inputValue(),/\[x\]/);
     await p.click('[data-preview]');
     await p.locator('.wiki-preview .wk-check').click();
     assert.match(await field.inputValue(),/\[ \]/);
     await p.click('[data-preview]');
     await rich.focus();
     await rich.evaluate(t=>{
       const dt=new DataTransfer();dt.items.add(new File(['fake'],'demo.png',{type:'image/png'}));
       t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,cancelable:true,bubbles:true}));
     });
     await p.waitForSelector('.wiki-rich .wk-inline');
     assert.equal(await p.locator('[data-recover],[data-history],[data-draft]').count(),0);
     await p.click('[data-more]');await p.click('[data-source]');
     assert.match(await field.inputValue(),/demo.png/);
     assert.doesNotMatch(await field.inputValue(),/wk-inline|<img/);
     await field.fill('');
     await p.click('[data-more]');await p.click('[data-source]');
     await rich.focus();await p.keyboard.press('/');
     await input.fill('카드');await input.press('Enter');
     await p.click('.wk-editor [data-preview]');
     await p.waitForSelector('.wiki-preview [data-kind=카드]');
     await p.click('[data-publish]');
     await p.waitForSelector('.shared-reading [data-kind=카드]');
     assert.equal(await p.evaluate(()=>sessionStorage.getItem('hub-wiki-draft:shared:/')),null);
   }
   console.log(width,kind,menu.length);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
