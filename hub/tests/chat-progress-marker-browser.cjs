'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const line='[[HUB_PROGRESS|'+'a'.repeat(24)+'|34|[Build] 대기 메시지 15개 확인 [1/2]]]';
  const code='\x60\x60\x60txt\n'+line+'\n\x60\x60\x60';
  data.messages.splice(0,Infinity,
    {role:'user',text:line+'\n이 문구가 보입니다'},
    {role:'assistant',text:line},
    {role:'assistant',text:'앞\n'+line+'\n뒤'},
    {role:'assistant',text:code});
  data.line='running\n• '+line+'\nready';
  try{
    for(const width of [320,1366]){
      const p=await b.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const rows=p.locator('#chatMsgsHost .msg[data-gi]');
      await rows.first().waitFor();
      const check=async()=>{
        assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.gi)),['0','2','3']);
        assert.ok((await rows.first().innerText()).includes(line));
        assert.doesNotMatch(await rows.nth(1).innerText(),/HUB_PROGRESS/);
        assert.match(await rows.last().innerText(),/HUB_PROGRESS/);
        assert.equal(await p.locator('.chat-live-pre').first().textContent(),'running\nready');
      };
      await p.locator('.chat-live-pre').first().waitFor();
      await check();
      const bad=await p.evaluate(s=>{
        for(let i=0;i<s.length;i++){
          const lines=['앞','• '+s.slice(0,i),'  '+s.slice(i),'뒤'];
          if(formatLiveTermPreview(lines)!=='앞\n뒤')return i;
        }
        for(let end=16;end<s.length;end++){
          const partial=['앞','• '+s.slice(0,15),'  '+s.slice(15,end),'• next'];
          if(formatLiveTermPreview(partial)!=='앞\n• next')return end;
        }
        return -1;
      },line);
      assert.equal(bad,-1);
      await p.reload();
      await p.locator('.chat-live-pre').first().waitFor();
      await check();
      console.log('PASS SMART preview and restored chat',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
