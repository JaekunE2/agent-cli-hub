'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./terminal-phase-fixture.cjs')('codex',async({term,open,cli,write,show,server,read})=>{
  const title='사내 PC에 공유할 화면이 어느 것인가요? 오늘 생성한 결과도 있어 확인합니다.';
  const options=['오늘 만든 결과 화면','이전 장애 분석','두 화면 모두'];
  const append=payload=>fs.appendFileSync(cli,JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),payload})+'\n');
  function tool(name,questions){
    append({type:'function_call',name,arguments:JSON.stringify({private:'hidden field',questions})});
  }
  tool('exec_command',[{title:'hidden field'}]);
  tool('request_user_input_async',[{title,options}]);
  tool('exec_command');
  tool('exec_command');
  write('> 작업 중\r\n? '+title+'\r\n• '+options.join('\r\n• ')+'\r\n• 다음 명령 실행\r\n›');
  const data=await (await server.api('transcript?id='+term.meta.sessionId)).json();
  a.deepEqual(data.messages.flatMap(m=>m.userQuestions||[]),[{title,options}]);
  a.ok(!JSON.stringify(data).includes('hidden field'));
  const cards=[];
  for(const width of [1280,390]){
    const page=await open(width);
    await show(page,'chat');
    const card=page.locator('[data-history-question]');
    cards.push(card);
    await card.waitFor();
    a.equal(await card.locator('.chat-prompt-q').textContent(),title);
    a.deepEqual(await card.locator('button .chat-prompt-lbl').allTextContents(),options);
    a.equal(await page.locator('[data-prompt-card]:visible').count(),0);
    const box=page.locator('.chat-reply-in textarea:visible');
    await box.fill('초안');
    await card.locator('button').last().click();
    a.equal(await box.inputValue(),'초안\n\n'+options[2]);
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    a.ok((await card.screenshot()).length>1000);
  }
  append({type:'message',role:'user',content:[{type:'input_text',text:options[2]}]});
  for(const card of cards){
    await card.locator('ol').waitFor();
    a.deepEqual(await card.locator('li').allTextContents(),options);
    a.equal(await card.locator('button').count(),0);
  }
  a.equal(read('keys'),'');
  console.log('PASS async question + trailing tools, preserve draft, read-only after answer 1280/390');
}).catch(e=>{console.error(e);process.exitCode=1});
