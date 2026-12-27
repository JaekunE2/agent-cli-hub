'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'api-candidates-'));
  const {hub,route,cwd,git}=require('./candidate-fixture')(root);
  const id='chat-'+require('node:crypto').randomUUID(),calls=[],errors=[];
  const chat={id,cwd,status:'idle',agent:'local',branch:{parentSessionId:'source'},serverId:'fixture',account:'fixture-model',messages:[],revision:0};
  hub.structuredChat={load:key=>key===id?chat:null,activeStates:()=>({})};
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    if(u.pathname==='/api/structured-chat'){
      if(req.method==='POST'){
        let body='';for await(const c of req)body+=c;
        calls.push(JSON.parse(body));
      }
      res.end(JSON.stringify(chat));return true;
    }
    if(u.pathname==='/api/local-llm/servers'){res.end('{"efforts":["auto"]}');return true;}
    return route(u,req,res);
  });
  const browser=await chromium.launch(),page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  try{
    await page.goto(app.url);
    await page.evaluate(data=>mountStructuredChat(document.querySelector('#view'),viewGen,data),chat);
    assert.equal(await page.locator('#bar [data-structured-origin]').count(),0);
    await page.fill('textarea[aria-label="메시지"]','keep draft');
    await page.evaluate(sid=>{
      state.sel={kind:'structured',id:sid};
      const target=document.createElement('div');
      target.id='fix-in-structured';
      document.body.append(target);
      previewFailure(target,{steps:[],results:[{device:'desktop',error:'TypeError',incidents:[]}]},{sid},'index.html');
    },id);
    await page.click('#fix-in-structured button');
    assert.match(await page.inputValue('textarea[aria-label="메시지"]'),/^keep draft[\s\S]*TypeError/);
    assert.equal(calls.length,0);
    await page.fill('textarea[aria-label="메시지"]','button for mobile');
    const menu=async label=>{
      await page.click('[data-structured-verify]');
      await page.getByText(label,{exact:true}).click();
    };
    const shortcut=page.getByRole('button',{name:'여러 에이전트로 비교',exact:true});
    assert.equal(await shortcut.count(),0);
    await page.fill('textarea[aria-label="메시지"]','Claude와 Codex가 각각 구현해줘 button for mobile');
    await shortcut.click();
    await page.waitForSelector('[data-candidates-form] form');
    assert.equal(await page.inputValue('[name=first]'),'claude');
    assert.equal(await page.inputValue('[name=second]'),'codex');
    assert.equal(calls.length,0);
    await page.fill('[name=path]','');
    await page.check('[name=withScreen]');
    await page.fill('[name=expected]','codex');
    await page.click('[data-candidates-form] [type=submit]');
    await page.locator('.candidate-screens img').nth(3).waitFor({state:'attached'});
    assert.equal(await page.locator('[data-candidate-apply]').count(),1);
    assert.equal(await page.inputValue('textarea[aria-label="메시지"]'),'');
    assert.equal(calls.length,0);
    const url=app.url+'/api/projects/candidates?sid='+id;
    const {run}=await (await fetch(url)).json();
    const apply=async pass=>fetch(url,{method:'POST',body:JSON.stringify({
      action:'apply',id:run.id,candidateId:run.candidates.find(c=>c.screen.passed===pass).id
    })});
    assert.equal((await apply(false)).status,409);
    chat.status='working';
    assert.equal((await apply(true)).status,409);
    chat.status='idle';
    assert.match(git('show','HEAD:web/index.html'),/original/);
    await page.keyboard.press('Escape');
    const sent=page.waitForResponse(r=>r.url().includes('/api/structured-chat')&&r.request().method()==='POST');
    await menu('독립 브랜치에서 새 작업');
    await page.click('.hub-confirm [value=ok]');
    await sent;
    assert.equal(calls[0].serverId,chat.serverId);
    assert.equal(calls[0].account,chat.account);
    assert.notEqual(calls[0].cwd,cwd);
    assert.ok(fs.existsSync(path.join(calls[0].cwd,'index.html')));
    assert.deepEqual(errors,[]);
    console.log('PASS structured chat, failed screen, busy apply and isolate');
  }catch(e){
    console.error(errors,await page.locator('[data-candidates-status],[data-candidates-results]').allTextContents());throw e;
  }finally{
    await browser.close();await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
