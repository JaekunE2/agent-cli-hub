'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(4500);
  await p.goto(app.url);await p.waitForFunction(()=>booted);
  const files={a:'new\nx\nadded\n',b:'bad'};
  const patch='@@ -1 +1 @@\n-old\n+new\n@@ -3 +3 @@\n-prev\n+added';
  let writes=0;
  await p.route('**/api/transcript/work-diff?*',r=>r.fulfill({json:{patch}}));
  await p.route('**/api/code/file*',r=>{
    const data=r.request().postDataJSON(),path=data?.path||new URL(r.request().url()).searchParams.get('path');
    if(data){assert.equal(data.expectedHash,files[path]);files[path]=data.content;writes++;}
    return r.fulfill({json:{ok:true,root:'D:/test',abs:'D:/test/'+path,path,content:files[path],hash:files[path]}});
  });
  await p.evaluate(()=>openChatWorkDiff('s','r','a','D:/test'));
  const click=t=>p.getByText(t,{exact:true}).first().tap();
  await click('검토 완료');
  await click('현재와 비교');
  await p.locator('.work-compare').getByText(/변경점이 없습니다/).first().waitFor();
  await click('구간 되돌리기');await click('되돌리기 확인');
  await p.getByText('다시 적용',{exact:true}).press('Enter');assert.equal(files.a,'old\nx\nadded\n');
  await p.getByText('다시 적용 확인').press('Enter');await p.getByText('다시 적용했습니다.').waitFor();
  assert.equal(files.a,'new\nx\nadded\n');
  await p.keyboard.press('Escape');
  await p.evaluate(()=>openWorkBatch('s','r','D:/test',['a','b'].map(path=>({path,hasDiff:true}))));
  for(const input of await p.locator('.work-batch input').all())await input.check();
  await click('선택 파일 확인');await p.getByText(/일치하지 않아/).waitFor();
  assert.equal(writes,2);files.b=files.a;
  await p.getByText('선택 파일 확인').press('Enter');await p.getByText('되돌리기 확인').press('Enter');
  await p.getByText(/2 \/ 2 · 되돌렸습니다/).waitFor();
  assert.equal(files.a,files.b);assert.equal(files.a,'old\nx\nprev\n');
  console.log('PASS block undo, redo, compare and batch preflight');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
