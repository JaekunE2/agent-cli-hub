'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const code=require('../code-workspace');
(async()=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-undo-'));
  const history=require('../code-workspace-operations').createCodeOperations(cwd);
  const file='테스트.txt',full=path.join(cwd,file),text='new\r\nkeep\r\n';
  fs.writeFileSync(full,text);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage();
    p.setDefaultTimeout(5000);
    await p.route('**/api/transcript/work-diff?*',r=>r.fulfill({json:{patch:'@@ -1 +1 @@\n-old\n+new'}}));
    await p.route('**/api/code/file*',async r=>{
      const input=r.request().postDataJSON();
      try {
        if(!input)return await r.fulfill({json:code.readWorkspaceFile(cwd,file)});
        assert.equal(input.path,file);
        assert.equal(input.force,undefined);
        const json=await code.writeWorkspaceFile(cwd,file,input.content,{
          expectedHash:input.expectedHash,beforeWrite:()=>history.backup(cwd,file,full)
        });
        await r.fulfill({json});
      }catch(e){await r.fulfill({status:409,json:{error:e.message}})}
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    const open=()=>p.evaluate(([file,cwd])=>openChatWorkDiff('s','r',file,cwd),[file,cwd]);
    const foot=p.locator('.chat-work-undo');
    const prepare=()=>foot.getByText('이 파일 변경 되돌리기').click();
    const apply=()=>foot.getByText('되돌리기 확인').click();
    await open();await prepare();
    await foot.getByText('취소').click();
    assert.equal(fs.readFileSync(full,'utf8'),text);
    await prepare();
    fs.appendFileSync(full,'later');
    await apply();
    await foot.getByText(/확인 중 파일이 변경/).waitFor();
    assert.equal(fs.readFileSync(full,'utf8'),text+'later');
    await prepare();await apply();
    await foot.getByText(/되돌렸습니다/).waitFor();
    assert.equal(fs.readFileSync(full,'utf8'),'old\r\nkeep\r\nlater');
    assert.equal(history.history(cwd,file,history.history(cwd,file).ids[0]).content,text+'later');
    await p.mouse.click(5,5);
    await foot.waitFor({state:'detached'});
    console.log('PASS file undo, conflict, backup and dismiss');
  }finally{await b.close();await app.close();fs.rmSync(cwd,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
