'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
(async()=>{
  const settings={autoApproveCommands:false,autoApproveDeletes:false,limitRounds:false};
  const servers=['a','b'].map(id=>({id,label:'평가 '+id,models:['demo'],url:'https://'+id+'.example.test:8000/'}));
  const calls=[];
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,390,768,1440]){
      const p=await browser.newPage({viewport:{width,height:660}});
      p.setDefaultTimeout(4000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/**',async r=>{
        const u=new URL(r.request().url());
        const body=r.request().method()==='POST'?r.request().postDataJSON():null;
        if(u.pathname==='/api/local-llm/servers'){
          if(body) settings[body.action==='command-auto-approve'?'autoApproveCommands':'autoApproveDeletes']=body.enabled;
          return r.fulfill({json:{servers,settings,models:['one']}});
        }
        if(u.pathname==='/api/operator'){
          if(body) calls.push(body);
          return r.fulfill({json:{agent:'codex',checkEveryMin:0,enabled:false}});
        }
        if(u.pathname==='/api/delegation/config') return r.fulfill({json:{config:{mode:'confirm',allowedAgents:['codex']}}});
        return r.continue();
      });
      await p.goto(app.url+'/?open=appearance');
      await p.click('.settings-index [aria-controls="settings-sgDelegation"]');
      await p.click('#sgLocalLlm button');
      assert.match(await p.locator('.local-hosts').innerText(), /b.example.test:8000/);
      await p.click('[data-check-connection=b]');
      await p.locator('[data-local-health]').getByText('연결 확인됨',{exact:false}).first().waitFor({timeout:1600});
      const field=k=>p.locator('[data-local-setting=autoApprove'+k+']');
      for(const [cmd,del] of [[false,false],[true,false],[true,true],[false,true]]){
        for (const [k,v] of [['Commands',cmd],['Deletes',del]]) {
          await field(k).setChecked(v);
          await p.locator('[data-local-setting=autoApproveCommands]:enabled').waitFor();
        }
        const [ask,allow]=(await p.locator('[data-local-approval]').innerText()).split('\n');
        for(const [name,v] of [['명령 실행',cmd&&del],['파일 삭제',del]]){
          assert.equal(allow.includes(name),v);
          assert.equal(ask.includes(name),!v);
        }
      }
      await p.click('#sgOperator button');
      assert.match(await p.locator('#sgOperator').innerText(),/정기 점검 끔/);
      await p.check('#opNoticeDeliver');
      assert.match(await p.locator('#opPreview').innerText(),/1시간/);
      await p.click('#opSaveRestart');
      await p.click('dialog.hub-confirm button[value=cancel]');
      assert.equal(calls.length,0);
      await p.click('#sgDelegation button');
      await p.locator('#delSaveBtn:enabled').waitFor();
      assert.match(await p.locator('#delPreview').innerText(),/Codex/);
      await p.check('[name=delAgent][value=claude]');
      assert.match(await p.locator('#delPreview').innerText(),/Claude/);
      await p.fill('.settings-find input','단축키');
      assert.ok(await p.locator('mark[data-preference]:visible').count()>=2);
      await p.press('.settings-find input','Escape');
      assert.equal(await p.locator('#delegationSettings').isVisible(),true);
      assert.equal(await p.locator('.settings-groups').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      assert.deepEqual(errors,[]);
      console.log('PASS approvals, recipients, policy, search',width);
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
