'use strict';
const fs=require('node:fs'),path=require('node:path');
const a=require('node:assert/strict'),receipts=require('./terminal-receipt-fixture.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,term,write,read,until,dir})=>{
  write('\x1b[2J\x1b[H─ Worked for 3s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  const {pid,startedAt,meta:{sessionId}}=term;
  let offset=0;
  for(const width of [390,1280]){
    const posts=[],checks=[],release=Promise.withResolvers();
    const p=await open(width,async page=>{
      await page.addInitScript(()=>window.HUB_RELAY=true);
      // Present the legacy console view of the test PTY. Rust still owns all input and receipts.
      await page.route('**/api/overview*',r=>r.fulfill({json:{terms:[],
        consoles:[{id:pid,title:'test',pids:[pid]}],
        live:[{pid,sessionId,startedAt,cwd:dir,agent:'codex'}],
        features:{consoleReceipts:true,deliveryLookup:true}}}));
    });
    await receipts(p,['/api/console/send','/api/console/delivery'],async(body,path,method,native)=>{
      if(path.endsWith('/delivery')){
        checks.push(body);
        return native();
      }
      posts.push(body);
      const reply=await native();
      if(reply.status!==200)return reply;
      await release.promise;
      return {fault:width===390?'reset':'partial'};
    });
    try{
      await p.evaluate(([id,session])=>select({kind:'console',id,session},'chat'),[String(pid),sessionId]);
      const input=p.locator('[data-chat-prompt]:visible').first();
      await input.fill('한글 😀');
      await input.press('Enter');
      await p.locator('.msg-pending').filter({hasText:'한글 😀'}).waitFor();
      await input.fill('next draft');
      release.resolve();
      await until(()=>checks.length===1);
      await p.waitForFunction(()=>!chatSendRecovery.size);
      a.equal(posts.length,1);
      a.ok(posts[0].deliveryId);
      a.deepEqual(checks,posts);
      a.equal(posts[0].expectedConsolePid,pid);
      a.equal(posts[0].expectedSessionId,sessionId);
      a.equal(posts[0].expectedStartedAt,startedAt);
      a.equal(posts[0].expectedWindowId,undefined);
      a.equal(await input.inputValue(),'next draft');
      await until(()=>read('keys').slice(offset).endsWith('\x1b[201~\r'));
      const packet=read('keys').slice(offset);
      const file=packet.match(/Read the entire UTF-8 file at "([^"]+)"/)?.[1];
      a.equal(path.dirname(file),path.join(dir,'data','project-prompts'));
      a.equal(fs.readFileSync(file,'utf8'),'한글 😀');
      a.equal(packet.split('\x1b[200~').length,2);
      a.equal(packet.split('\r').length,2);
      offset+=packet.length;
      console.log('PASS console receipt, one PTY input, preserved draft',width);
    }finally{release.resolve()}
  }
}).catch(e=>{console.error(e);process.exitCode=1});
