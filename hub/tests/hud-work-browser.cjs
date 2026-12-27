'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const brief=require('../hud-brief');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,1280]){
   const p=await browser.newPage({viewport:{width,height:700}});
   p.setDefaultTimeout(6000);
   let calls=0,failure=false;
   const term={id:'33',exited:null,status:'busy',needsInput:true,responseKind:'approval',customTitle:'Signal HUD 통합 점검'};
   const jobs=[term];
   await p.route('**/api/overview',r=>r.fulfill({json:{terms:jobs,consoles:[],live:[],consolesOff:true}}));
   const json=brief({terms:[term],activeApiChats:[],attention:[{kind:'projects'}]});
   const at=json.at;
   json.days=require('../hud-days')({local:true,rows:[{at,state:'ok'},{at:at-86400000,state:'failed'}]},at);
   await p.route('**/api/hud-control',r=>r.fulfill({json:{controls:[]}}));
   await p.route('**/app-hud-studio/*/hub-brief',r=>{
    calls++;
    assert.equal(r.request().method(),'POST');
    assert.equal(r.request().postData(),null);
    assert.equal(r.request().headers()['x-studio'],'1');
    return r.fulfill({status:failure?503:200,json});
   });
   await p.route('**/app-signal-hud/fixture/sim',r=>r.fulfill({contentType:'text/html',
    body:'<form id="write"><input id="draft"><button id="send">보내기</button></form>'}));
   await p.goto(app.url+'/?t=fixture');
   await p.evaluate(t=>{
    const host=document.createElement('div');
    host.style.cssText='position:fixed;inset:0;z-index:1;background:var(--bg)';
    if(innerWidth>800)host.style.left='400px';
    const pc=document.createElement('iframe');
    pc.src='/app-signal-hud/fixture/sim';
    document.body.append(host);
    host.append(pc);
    state.terms=[t];
    window.select=(item,tab)=>{window.openedWork=[item,tab]};
    mountHudControls(pc);
   },term);
   await p.locator('[data-hud-work]').click();
   const box=p.locator('.hud-work');
   await box.getByText('프로젝트 검토').waitFor();
   assert.match(await box.innerText(),/승인 필요/);
   assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   await box.locator('button').evaluate(b=>b.dataset.same='true');
   failure=true;
   await p.locator('[data-again]').click();
   await p.getByText(/이전 결과 .*연결을 확인하세요/).waitFor();
   failure=false;
   await p.locator('[data-again]').click();
   await p.getByText(/30초마다 갱신/).waitFor();
   await box.locator('[data-same]').click();
   assert.deepEqual(await p.evaluate(()=>window.openedWork),[{kind:'term',id:'33'},'chat']);
   assert.equal(calls,3);
   assert.equal(await box.count(),0);
   const frame=p.frameLocator('iframe[src$="/fixture/sim"]');
   await frame.locator('#draft').fill('허브 업무 정리해 줘');
   await frame.locator('#send').click();
   await box.getByText('프로젝트 검토').waitFor();
   assert.equal(await frame.locator('#draft').inputValue(),'');
   await p.keyboard.press('Escape');
   await box.waitFor({state:'detached'});
   const form=frame.locator('#write');
   await form.evaluate(f=>f.addEventListener('submit',e=>{e.preventDefault();f.dataset.sent='yes'}));
   for(const [text,period] of [['그럼 어제는 몇 건이야?','yesterday'],['오늘이랑 어제 비교해 줘','compare']]){
    await frame.locator('#draft').fill(text);
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null);
    await box.getByText(/집계 1건/).first().waitFor();
    assert.equal(await p.locator('[data-period][aria-pressed=true]').getAttribute('data-period'),period);
    assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    if(period==='compare')assert.match(await box.innerText(),/어제[\s\S]*확인 필요\s+1건[\s\S]*오늘[\s\S]*실행 성공\s+1건/);
    await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
   }
   assert.equal(calls,6);
   await frame.locator('#draft').fill('그럼 어제는 몇 건이었어?');
   await p.evaluate(()=>{const now=Date.now();Date.now=()=>now+301000});
   await frame.locator('#send').click();
   assert.equal(await form.getAttribute('data-sent'),null);
   await box.getByText(/집계 1건/).waitFor();
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   await p.keyboard.press('Escape');
   await box.waitFor({state:'detached'});
   assert.equal(calls,7);
   for(const [text,period] of [['오늘 업무 요약해 줘','today'],['그럼 어제는 뭐 했어?','yesterday'],['허브 어제 진행률 알려 줘','yesterday'],
    ['허브 어제 진행률은 몇 퍼센트였나요?','yesterday'],['어제랑 오늘 진행률을 비교해 줘','compare'],['어제랑 오늘 업무를 비교해 주세요','compare']]){
    await frame.locator('#draft').fill(text);
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null);
    await box.getByText(/집계 1건/).first().waitFor();
    assert.equal(await p.locator('[data-period][aria-pressed=true]').getAttribute('data-period'),period);
    assert.equal((await box.innerText()).includes('진행률은 현재 작업만'),text.includes('진행률'));
    await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
   }
   assert.equal(calls,13);
   await frame.locator('#draft').fill('허브 지난주 업무 요약해 줘');
   await frame.locator('#send').click();
   await p.getByText(/오늘·어제의 실행 기록만/).waitFor();
   assert.equal(await form.getAttribute('data-sent'),null);
   assert.equal(await box.count(),0);
   assert.equal(calls,13);
   const previous=calls;
   for(const [q,period] of [['그럼 지금은?','live'],['그럼 어제 산출물은 몇 개야?','yesterday'],
    ['그럼 지금 진행률은?','live'],['어제 실패한 건 몇 개야?','yesterday'],['허브 오늘 실행 기록','today']]){
    await frame.locator('#draft').fill(q);
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null,q);
    await box.getByText(period==='live'?/승인 필요/:/집계 1건/).first().waitFor();
    assert.equal(await p.locator('[data-period][aria-pressed=true]').getAttribute('data-period'),period);
    await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
   }
   assert.equal(calls,previous+5);
   for(const q of ['지금은몇시야','오늘주문은몇건이야','어제산출물보내줘','그럼지금승인해줘','코덱스:어제실패건수'])
    assert.equal(await p.evaluate(text=>hudWorkPeriod(text,true),q),undefined,q);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('그럼지금은',false)),undefined);
   const beforeRetry=calls;
   await frame.locator('#draft').fill('허브 오늘 업무 요약');
   await frame.locator('#send').click();
   await box.getByText(/집계 1건/).waitFor();
   await p.locator('[data-period=yesterday]').click();
   await p.keyboard.press('Escape');
   await box.waitFor({state:'detached'});
   for(const q of ['다시 조회해 줘','그럼 다시 확인해 주세요']){
    failure=q==='다시 조회해 줘';
    await frame.locator('#draft').fill(q);
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null,q);
    assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
    if(failure)await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
    else await box.getByText(/확인 필요\s+1건/).waitFor();
    await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
   }
   assert.equal(calls,beforeRetry+3);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('다시조회해줘',false)),undefined);
   for(const q of ['다시실행해줘','다시승인해줘','내주문다시확인해줘','다시조회하지마'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true),q),undefined,q);
   await frame.locator('#draft').fill('허브 승인해 줘');
   await frame.locator('#send').click();
   assert.equal(await form.getAttribute('data-sent'),'yes');
   assert.equal(calls,beforeRetry+3);
   await form.evaluate(f=>delete f.dataset.sent);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   async function lookup(text,match){
    await frame.locator('#draft').fill(text);
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null,text);
    await box.getByText(match).first().waitFor();
   }
   async function closeWork(){
    await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
   }
   const start=calls;
   const day=json.days.yesterday,rows=json.items.wait;
   json.days.yesterday={...day,ok:1};
   await lookup('허브 어제 업무 요약',/불러오지 못했습니다/);
   assert.doesNotMatch(await box.innerText(),/실행 성공|집계 1건/);
   await closeWork();
   json.days.yesterday=day;
   json.items.wait=null;
   await lookup('그럼 다시 시도해 주세요',/확인 필요\s+1건/);
   await p.locator('[data-period=live]').click();
   await box.getByText(/불러오지 못했습니다/).waitFor();
   assert.doesNotMatch(await box.innerText(),/집계 1건/);
   await closeWork();
   json.items.wait=rows;
   json.counts.wait=0;
   await lookup('새로고침해 줘',/불러오지 못했습니다/);
   assert.doesNotMatch(await box.innerText(),/승인 필요/);
   await closeWork();
   json.counts.wait=1;
   await lookup('재시도',/승인 필요/);
   await closeWork();
   assert.equal(calls,start+4);
   await lookup('허브 어제 업무 요약',/확인 필요\s+1건/);
   await closeWork();
   await lookup('그럼 실패한 건 몇 개야?',/확인 필요\s+1건/);
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   await p.locator('[data-period=compare]').click();
   await closeWork();
   await lookup('산출물은 몇 개야?',/실행 성공\s+1건/);
   assert.match(await box.innerText(),/어제[\s\S]*오늘/);
   await closeWork();
   assert.equal(calls,start+7);
   for(const q of ['실패한주문은몇건이야','실패한건다시실행해줘','산출물보내줘','코덱스:성공은몇건이야'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'today'),q),undefined,q);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('성공은몇건이야',true,'live')),undefined);
   const since=calls;
   json.counts.busy=1;
   const job={term:'44',label:'진행 중',startedAt:at-60000,percent:46};
   json.items.busy=[job];
   await lookup('허브 진행률 알려 줘',/46%/);
   await closeWork();
   failure=true;
   await frame.locator('#draft').fill('그럼 아까보다 진행률은?');
   await frame.locator('#send').click();
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   assert.equal(await form.getAttribute('data-sent'),null);
   await closeWork();
   failure=false;
   job.percent=79;
   await lookup('다시 시도해 줘',/진행률 46% → 79%/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   job.percent=11;
   job.startedAt++;
   await lookup('직전 조회와 비교해 줘',/작업이 바뀌어/);
   assert.doesNotMatch(await box.innerText(),/79%/);
   await closeWork();
   delete job.startedAt;
   await lookup('아까랑 뭐가 달라졌어?',/같은 작업의 진행률을 확인할 수 없어요/);
   await closeWork();
   await p.evaluate(()=>{const before=Date.now();Date.now=()=>before+301000});
   await lookup('허브 진행률이 얼마나 올랐어?',/최근 5분/);
   await closeWork();
   assert.equal(calls,since+6);
   json.counts.busy=2;
   const a={term:'44',label:'진행 중',percent:42,startedAt:at-100000};
   const b={term:'45',label:'진행 중',percent:61,startedAt:at-20000};
   json.items.busy=[a,b];
   jobs.push(
    {id:'44',exited:null,status:'busy',customTitle:'지도 그리기'},
    {id:'45',exited:null,status:'busy',customTitle:'그래프 분석'});
   await p.evaluate(jobs=>{state.terms=jobs},jobs);
   await lookup('허브 진행률 알려 줘',/42%/);
   await closeWork();
   json.items.busy=[b,a];
   a.percent=b.percent=78;
   // Simulate an older overview arriving between the two progress reads.
   const delayed=jobs.splice(1,1)[0];
   await p.evaluate(list=>{state.terms=list},jobs);
   await lookup('아까랑 뭐가 달라졌어?',/직전 조회 대비/);
   assert.equal(await box.locator('[data-job="44"]').count(),0);
   assert.match(await box.innerText(),/42% → 78%/);
   jobs.splice(1,0,delayed);
   await p.evaluate(list=>{state.terms=list},jobs);
   assert.match(await box.locator('[data-job="44"]').innerText(),/42% → 78%/);
   assert.match(await box.locator('[data-job="45"]').innerText(),/61% → 78%/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,since+8);
   await lookup('각각 몇 퍼센트야?',/78%/);
   assert.equal(await p.locator('[data-period=live]').getAttribute('aria-pressed'),'true');
   await closeWork();
   b.percent=94;
   await lookup('그럼 작업별로 얼마나 달라졌어?',/직전 조회 대비/);
   assert.match(await box.locator('[data-job="45"]').innerText(),/78% → 94%/);
   assert.doesNotMatch(await box.locator('[data-job="44"]').innerText(),/94%/);
   await closeWork();
   await lookup('어제는 각각 몇 퍼센트였어?',/진행률은 현재 작업만/);
   assert.match(await box.innerText(),/확인 필요\s+1건/);
   assert.doesNotMatch(await box.innerText(),/78%|94%/);
   await closeWork();
   assert.equal(calls,since+11);
   await lookup('오늘이랑 어제 각각 몇 건이야?',/실행 성공\s+1건/);
   assert.equal(await p.locator('[data-period=compare]').getAttribute('aria-pressed'),'true');
   assert.match(await box.innerText(),/어제[\s\S]*확인 필요\s+1건[\s\S]*오늘/);
   await closeWork();
   await lookup('그럼 실패한 건 몇 개야?',/실행 성공\s+1건/);
   assert.equal(await p.locator('[data-period=compare]').getAttribute('aria-pressed'),'true');
   await closeWork();
   await lookup('그럼 2번 작업은?',/휴대폰의 작업 번호는 PC와 공유되지 않아요/);
   assert.match(await box.innerText(),/지도 그리기/);
   assert.match(await box.innerText(),/그래프 분석/);
   await closeWork();
   assert.equal(calls,since+14);
   json.items.wait=[{term:'33',label:'승인 필요',minutes:-5,percent:62}];
   json.items.review=[{label:'non-public note',minutes:98}];
   await lookup('허브 업무 정리해 줘',/승인 필요/);
   assert.doesNotMatch(await box.innerText(),/non-public note|분 대기|62%/);
   assert.match(await box.innerText(),/세부 상태 확인 불가/);
   await closeWork();
   json.items.wait[0].minutes=17;
   await lookup('그럼 지금은?',/승인 필요 · 17분 대기/);
   await closeWork();
   assert.equal(calls,since+16);
   await lookup('허브 어제 업무 요약',/확인 필요\s+1건/);
   await closeWork();
   await lookup('그럼 총 몇 건이야?',/확인 필요\s+1건/);
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   await closeWork();
   failure=true;
   await frame.locator('#draft').fill('오늘 지금까지 몇 건 성공했어?');
   await frame.locator('#send').click();
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   assert.equal(await form.getAttribute('data-sent'),null);
   await closeWork();
   failure=false;
   for(const q of ['다시 시도해 줘','그럼 현재까지 산출물은 몇 개야?','오늘 성공한 작업 수는?']){
    await lookup(q,/실행 성공\s+1건/);
    assert.equal(await p.locator('[data-period=today]').getAttribute('aria-pressed'),'true');
    assert.doesNotMatch(await box.innerText(),/확인 필요\s+1건|%/);
    await closeWork();
   }
   assert.equal(calls,since+22);
   for(const [q,check] of [
    ['어제보다 오늘 성공한 작업이 몇 건 줄었어?',/실행 성공은 어제 0건, 오늘 1건으로 1건 늘었어요/],
    ['오늘은 어제보다 실패가 몇 건 늘었어?',/실패 또는 확인 필요는 어제 1건, 오늘 0건으로 1건 줄었어요/],
    ['어제랑 오늘 산출물 건수 차이는?',/산출물은 어제와 오늘 모두 0건/],
    ['어제랑 오늘 건너뜀 차이가 몇 건이야?',/건너뜀은 어제와 오늘 모두 0건/],
    ['오늘이랑 어제는 몇 건 차이야?',/전체 집계는 어제와 오늘 모두 1건/]
   ]){
    await lookup(q,check);
    assert.equal(await p.locator('[data-period=compare]').getAttribute('aria-pressed'),'true');
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await closeWork();
   }
   const savedDay=json.days.yesterday;
   json.days.yesterday={...savedDay,partial:true};
   await lookup('어제보다 오늘 성공이 몇 건 늘었어?',/일부 기록만 있어 정확한 차이를 알 수 없어요/);
   assert.doesNotMatch(await box.innerText(),/늘었어요|줄었어요|모두/);
   await closeWork();
   json.days.yesterday=json.days.today;
   await lookup('어제보다 몇 건 더 성공했어?',/불러오지 못했습니다/);
   assert.doesNotMatch(await box.innerText(),/늘었어요|줄었어요|모두/);
   await closeWork();
   json.days.yesterday=savedDay;
   await lookup('재시도',/실행 성공은 어제 0건, 오늘 1건으로 1건 늘었어요/);
   await closeWork();
   assert.equal(calls,since+30);
   let resolveRead;
   const waiting=new Promise(done=>resolveRead=done);
   await p.route('**/app-hud-studio/*/hub-brief',resolveRead,{times:1});
   await frame.locator('#draft').fill('허브 어제 업무 요약');
   await frame.locator('#send').click();
   const interrupted=await waiting;
   assert.equal(interrupted.request().postData(),null);
   const again=p.locator('[data-again]');
   assert(await again.isDisabled());
   await closeWork();
   await lookup('다시 시도해 줘',/확인 필요\s+1건/);
   await interrupted.fulfill({status:503,json:{}});
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   assert(await again.isEnabled());
   await closeWork();
   await lookup('어제보다 오늘 성공이 몇 건 늘었어?',/1건 늘었어요/);
   await p.evaluate(()=>{const now=Date.now();Date.now=()=>now+301000});
   failure=true;
   await again.click();
   await p.getByText(/이전 결과 .*연결을 확인하세요/).waitFor();
   await closeWork();
   failure=false;
   await lookup('그럼 재시도해 줘',/실행 성공은 어제 0건, 오늘 1건으로 1건 늘었어요/);
   await closeWork();
   assert.equal(calls,since+34);
   await lookup('오늘 말고 어제 업무 요약',/확인 필요\s+1건/);
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   await closeWork();
   failure=true;
   await frame.locator('#draft').fill('아니 어제 말고 오늘은?');
   await frame.locator('#send').click();
   assert.equal(await form.getAttribute('data-sent'),null);
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   await closeWork();
   failure=false;
   for(const q of ['다시 시도해 줘','그럼 실패는?','산출물은요?','건너뛴 건?']){
    await lookup(q,/실행 성공\s+1건/);
    assert.equal(await p.locator('[data-period=today]').getAttribute('aria-pressed'),'true');
    assert.doesNotMatch(await box.innerText(),/확인 필요\s+1건/);
    await closeWork();
   }
   assert.equal(calls,since+40);
   await lookup('그럼 어제 거 다시 불러 줘',/확인 필요\s+1건/);
   await closeWork();
   await lookup('그중에서 성공한 건 몇 개야?',/실행 성공\s+0건/);
   assert.doesNotMatch(await box.innerText(),/확인 필요|산출물|건너뜀/);
   await closeWork();
   await lookup('그럼 오늘은?',/실행 성공\s+1건/);
   assert.doesNotMatch(await box.innerText(),/확인 필요|산출물/);
   await closeWork();
   await lookup('어제랑 오늘 다시 비교해 줘',/확인 필요\s+1건/);
   await closeWork();
   await lookup('그중에 실패한 건 몇 건이야?',/확인 필요\s+1건/);
   assert.match(await box.innerText(),/어제[\s\S]*확인 필요\s+1건[\s\S]*오늘[\s\S]*확인 필요\s+0건/);
   assert.doesNotMatch(await box.innerText(),/실행 성공|산출물/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,since+45);
   const priorDays=calls;
   await lookup('오늘보다 어제 성공이 몇 건 더 많아?',/실행 성공은 오늘 1건, 어제 0건으로 어제가 1건 더 적었어요/);
   assert.equal(await box.locator('section strong').first().innerText(),'오늘');
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   failure=true;
   await frame.locator('#draft').fill('그럼 실패는?');
   await frame.locator('#send').click();
   assert.equal(await form.getAttribute('data-sent'),null);
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   await closeWork();
   failure=false;
   await lookup('다시 시도해 줘',/실패 또는 확인 필요는 오늘 0건, 어제 1건으로 어제가 1건 더 많았어요/);
   await closeWork();
   await lookup('반대로 비교해 줘',/실패 또는 확인 필요는 어제 1건, 오늘 0건으로 1건 줄었어요/);
   assert.equal(await box.locator('section strong').first().innerText(),'어제');
   await closeWork();
   await lookup('산출물은 몇 개 차이야?',/산출물은 어제와 오늘 모두 0건/);
   await closeWork();
   assert.equal(calls,priorDays+5);
   const waitingRows=json.items.wait;
   try{
    await lookup('지금 응답 대기 중인 작업이 몇 건이야?',/승인 필요 · 17분 대기/);
    await closeWork();
    await lookup('그럼 몇 분째야?',/응답 대기 1건. 최장 대기 17분 · 승인 필요/);
    assert.equal(await p.locator('[data-period=live]').getAttribute('aria-pressed'),'true');
    await closeWork();
    json.counts.wait=3;
    json.items.wait=[...waitingRows,{label:'선택 필요',minutes:27},{label:'not public',minutes:45}];
    await lookup('가장 오래 대기한 작업은 몇 분째야?',/확인된 최장 대기 27분 · 선택 필요/);
    assert.doesNotMatch(await box.innerText(),/not public|45분/);
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await closeWork();
    assert.equal(calls,priorDays+8);
   }finally{json.counts.wait=1;json.items.wait=waitingRows}
   const savedTotals={deliveryCount:json.deliveryCount,startupCount:json.startupCount,statusCount:json.statusCount,
     answerCount:json.answerCount,questionCount:json.questionCount,waitTimes:json.waitTimes,approvalCount:json.approvalCount,selectionCount:json.selectionCount,
     loginCount:json.loginCount,inputCount:json.inputCount};
   try{
    json.counts.wait=7;
    json.items.wait=Array.from({length:4},()=>({label:'입력 필요'}));
    json.approvalCount=2;
    json.inputCount=4;
    await lookup('허브 승인이 필요한 작업은 몇 건이야?',/승인 대기 2건/);
    await closeWork();
    delete json.approvalCount;
    await lookup('그럼 승인 대기는 몇 건이야?',/전체 승인 대기 건수는 확인할 수 없어요/);
    assert.doesNotMatch(await box.innerText(),/승인 대기 [07]건/);
    await closeWork();
    assert.equal(calls,priorDays+10);
    Object.assign(json,{approvalCount:1,selectionCount:2,loginCount:3,inputCount:4});
    json.counts.wait=10;
    await lookup('허브 선택이 필요한 작업은 몇 건이야?',/선택 대기 2건/);
    await closeWork();
    failure=true;
    await frame.locator('#draft').fill('그럼 로그인은요?');
    await frame.locator('#send').click();
    assert.equal(await form.getAttribute('data-sent'),null);
    await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
    await closeWork();
    failure=false;
    await lookup('다시 시도해 줘',/로그인 대기 3건/);
    await closeWork();
    await lookup('그럼 입력도?',/입력 대기 4건/);
    await closeWork();
    await lookup('왜 대기 중이야?',/입력 필요 4건, 승인 필요 1건, 선택 필요 2건, 로그인 필요 3건/);
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await closeWork();
    delete json.selectionCount;
    await lookup('그럼 선택은?',/전체 선택 대기 건수는 확인할 수 없어요/);
    await closeWork();
    await lookup('그럼 어제는?',/대기 상태와 진행률은 현재 작업만 확인/);
    assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
    assert.doesNotMatch(await box.innerText(),/선택 대기|입력 대기|로그인 대기/);
    await closeWork();
    assert.equal(calls,priorDays+17);
    await lookup('허브에서 내가 승인해야 할 작업이 몇 건이야?',/승인 대기 1건/);
    await closeWork();
    await lookup('그럼 내가 로그인해야 하는 건 몇 개야?',/로그인 대기 3건/);
    await closeWork();
    assert.equal(calls,priorDays+19);
    json.waitTimes={login:{known:2,longest:27},approval:{known:1,longest:6}};
    await lookup('그럼 몇 분째야?',/확인된 최장 대기 27분 · 로그인 대기 3건. 대기 시간 미확인 1건/);
    await closeWork();
    await lookup('그럼 승인은?',/최장 대기 6분 · 승인 대기 1건/);
    await closeWork();
    await lookup('허브에서 내가 입력해야 하는 작업은 몇 분째야?',/입력 대기 4건. 대기 시간을 확인할 수 없어요/);
    assert.doesNotMatch(await box.innerText(),/최장 대기 6분|최장 대기 27분/);
    await closeWork();
    assert.equal(calls,priorDays+22);
    await lookup('허브 승인 대기는 몇 건이야?',/승인 대기 1건/);
    await p.locator('[data-period=today]').click();
    assert.doesNotMatch(await box.innerText(),/승인 대기/);
    await p.locator('[data-period=live]').click();
    await box.getByText(/승인 대기 1건/).waitFor();
    await closeWork();
    await lookup('그럼 몇 분째야?',/최장 대기 6분 · 승인 대기 1건/);
    await closeWork();
    await lookup('허브 오늘보다 어제 성공이 몇 건 더 많아?',/어제가 1건 더 적었어요/);
    await p.locator('[data-period=today]').click();
    await p.locator('[data-period=compare]').click();
    await box.getByText(/어제가 1건 더 적었어요/).waitFor();
    await closeWork();
    await lookup('그럼 실패는?',/실패 또는 확인 필요는 오늘 0건, 어제 1건으로 어제가 1건 더 많았어요/);
    await p.locator('[data-period=today]').click();
    await closeWork();
    await lookup('그럼 실패는?',/실행 성공\s+1건/);
    assert.equal(await p.locator('[data-period=today]').getAttribute('aria-pressed'),'true');
    assert.doesNotMatch(await box.innerText(),/어제가 1건/);
    await closeWork();
    assert.equal(calls,priorDays+27);
    json.counts.wait=13;
    Object.assign(json,{answerCount:2,questionCount:1,selectionCount:2});
    await lookup('허브 답변이 필요한 작업은 몇 건이야?',/답변 필요 2건/);
    await closeWork();
    await lookup('그럼 내가 답해야 할 질문은 몇 개야?',/답변할 질문 1건/);
    await closeWork();
    assert.equal(calls,priorDays+29);
    json.counts.wait=17;
    delete json.deliveryCount;
    await lookup('허브 전송 확인이 필요한 작업은 몇 건이야?',/세부 상태 확인 불가/);
    await closeWork();
    Object.assign(json,{deliveryCount:2,startupCount:1,statusCount:1});
    await lookup('다시 시도해 줘',/전송 확인 2건/);
    await closeWork();
    await lookup('그럼 몇 분째야?',/전송 확인 2건. 대기 시간을 확인할 수 없어요/);
    await closeWork();
    json.waitTimes={delivery:{known:1,longest:12},startup:{known:1,longest:0}};
    await lookup('재시도',/확인된 최장 대기 12분 · 전송 확인 2건. 대기 시간 미확인 1건/);
    await closeWork();
    await lookup('그럼 시작 확인은?',/최장 대기 1분 미만 · 시작 확인 1건/);
    await closeWork();
    await lookup('상태 확인이 필요한 작업은 몇 개야?',/상태 확인 1건/);
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await closeWork();
    assert.equal(calls,priorDays+35);
    json.items.wait[0].minutes=37;
    await lookup('허브에서 내가 답해야 할 질문이 몇 건인지 알려 줘',/답변할 질문 1건/);
    await closeWork();
    await lookup('그럼 대기 시간은?',/답변할 질문 1건. 대기 시간을 확인할 수 없어요/);
    assert.doesNotMatch(await box.getByRole('status').first().innerText(),/37분/);
    await closeWork();
    await lookup('그럼 몇 건이야?',/답변할 질문 1건/);
    await closeWork();
    assert.equal(calls,priorDays+38);
    await lookup('허브 승인 대기랑 로그인 대기는 각각 몇 건이야?',/승인 대기 1건. 로그인 대기 3건/);
    await closeWork();
    await lookup('전송 확인이랑 시작 확인은 각각 몇 건이야?',/전송 확인 2건. 시작 확인 1건/);
    await closeWork();
    await lookup('그럼 각각 몇 분째야?',/확인된 최장 대기 12분 · 전송 확인 2건. 대기 시간 미확인 1건. 최장 대기 1분 미만 · 시작 확인 1건/);
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await closeWork();
    assert.equal(calls,priorDays+41);
    json.waitTimes.question={known:1,longest:7};
    await lookup('허브 내가 답해야 할 질문은 몇 건이야?',/답변할 질문 1건/);
    await closeWork();
    await lookup('그럼 대기한 지 얼마나 됐어?',/최장 대기 7분 · 답변할 질문 1건/);
    assert.doesNotMatch(await box.getByRole('status').first().innerText(),/37분/);
    await closeWork();
    await lookup('그중에 가장 오래된 건?',/최장 대기 7분 · 답변할 질문 1건/);
    await closeWork();
    await lookup('전체 대기 시간은?',/확인된 최장 대기 37분 · 입력 필요/);
    await closeWork();
    assert.equal(calls,priorDays+45);
    await lookup('허브에서 지금 답변할 질문이 있나요?',/답변할 질문 1건/);
    await closeWork();
    await lookup('그럼 안 읽은 답변 남았어?',/새 답변\s+\d+건/);
    await closeWork();
    await lookup('확인할 알림 있어?',/확인할 알림\s+1건/);
    await closeWork();
    await lookup('전송 확인할 거 있어?',/전송 확인 2건/);
    await closeWork();
    assert.equal(calls,priorDays+49);
    for(const q of ['허브전송해줘','허브전송확인해줘','전송확인필요한작업다시전송해줘','코덱스:전송확인건수알려줘'])
     assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'deliveryCount'),q),undefined,q);
    for(const q of ['허브에서내가승인해야할작업전부승인해줘','입력해야하는작업을취소해줘','코덱스:선택해야할건몇개야'])
     assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'selectionCount'),q),undefined,q);
   }finally{
    Object.assign(json,savedTotals);
    json.counts.wait=1;
    json.items.wait=waitingRows;
   }
   for(const q of ['반대로승인해줘','어제는오늘보다매출이얼마나많았어','주문은몇개차이야','코덱스:반대로비교해줘'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'diff.reverse.ok'),q),undefined,q);
   for(const q of ['아니오늘말고어제','산출물은요','실패는'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,false),q),undefined,q);
   for(const q of ['어제말고오늘주문은몇건이야','산출물보내줘','오늘말고어제승인해줘','코덱스:오늘말고어제업무'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'today'),q),undefined,q);
   for(const q of ['어제보다매출은몇건늘었어','오늘과어제주문건수차이는','어제보다성공률이얼마나올랐어','코덱스:어제보다몇건더성공했어'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'today'),q),undefined,q);
   for(const q of ['오늘현재까지몇명인가요','오늘총주문은몇건이야','지금까지몇건승인해줘','코덱스:오늘지금까지몇건성공했어'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'today'),q),undefined,q);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('오늘지금까지몇건성공했어',false)),undefined);
   for(const q of ['2번작업을승인해줘','오늘과어제주문은각각몇건이야','오늘이랑어제산출물을보내줘','각각몇퍼센트할인해줘'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'live'),q),undefined,q);
   for(const q of ['작업별로승인해줘','각각몇원할인해줘','각각진행률비교하지마','작업마다환율은얼마나올랐어','코덱스:각각몇퍼센트야'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'live'),q),undefined,q);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('각각몇퍼센트야',false)),undefined);
   for(const q of ['아까랑환율이얼마나달라졌어','진행률수정해줘','아까랑진행률비교하지마','코덱스:아까랑비교해줘'])
    assert.equal(await p.evaluate(q=>hudWorkPeriod(q,true,'live'),q),undefined,q);
   assert.equal(await p.evaluate(()=>hudWorkPeriod('아까랑뭐가달라졌어',false)),undefined);
   const reconnectBase=calls;
   failure=true;
   await p.locator('[data-hud-work]').click();
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   failure=false;
   await p.evaluate(()=>{
    document.querySelector('[data-period=today]').click();
    document.querySelector('[data-period=yesterday]').click();
   });
   await box.getByText(/확인 필요\s+1건/).waitFor();
   assert.equal(await p.locator('[data-period=yesterday]').getAttribute('aria-pressed'),'true');
   await p.locator('[data-period=today]').click();
   await box.getByText(/실행 성공\s+1건/).waitFor();
   assert.equal(calls,reconnectBase+2);
   await closeWork();
   const history=json.days;
   json.days=null;
   await lookup('허브 오늘 업무 요약',/기록을 불러오지 못/);
   json.days=history;
   await p.locator('[data-period=today]').click();
   await box.getByText(/실행 성공\s+1건/).waitFor();
   await p.locator('[data-period=today]').click();
   assert.equal(calls,reconnectBase+4);
   await closeWork();
   const now=Date.now();
   const terms=[1200001,600123,600000,500123,300098,123456,0,null].map((age,i)=>({
    id:i+1,exited:null,...(i<3?{responseKind:'approval'}:{needsInput:true}),attentionSince:age==null?null:now-age}));
   Object.assign(json,brief({terms,attention:[],activeApiChats:[]},now));
   await lookup('허브 대기 시간이 10분 이상인 작업은 몇 건이야?',/10분 이상 최소 3건, 최대 4건\. 대기 시간 미확인 1건/);
   await closeWork();
   await lookup('그중에 10분 넘은 건?',/10분 초과 최소 2건, 최대 3건\. 대기 시간 미확인 1건/);
   await closeWork();
   await lookup('그럼 5분 이상은?',/5분 이상 최소 5건, 최대 6건\. 대기 시간 미확인 1건/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,reconnectBase+7);
   await lookup('허브 승인 대기랑 입력 대기는 각각 몇 건이야?',/승인 대기 3건. 입력 대기 5건/);
   await closeWork();
   await lookup('그럼 각각 10분 이상은?',/승인 대기 3건. 10분 이상 3건. 입력 대기 5건\. 10분 이상 최대 1건\. 대기 시간 미확인 1건/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,reconnectBase+9);
   await lookup('그럼 시간 미확인은 몇 건이야?',/승인 대기 3건\. 대기 시간 미확인 0건\. 입력 대기 5건\. 대기 시간 미확인 1건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   const attention=Array.from({length:6},(_,i)=>({kind:'structured',id:'q'+i}))
   const read=async enabled=>require('../hud-brief').read(async path=>{
    if(path==='/api/overview')return {terms:[],attention,activeApiChats:[]}
    if(path==='/api/work-summary')return null
    const key=path.split('sessionId=')[1],i=Number(key.slice(1))
    return {key,available:true,enabled,currentId:'active',recent:[{
     requestId:'active',channel:'structured',status:'waiting',startedAt:now-3600000,
     waitingSince:now-(i===4?42:i+1)*60000}]}
   })
   Object.assign(json,await read(true));
   await lookup('허브 질문 대기 시간은?',/최장 대기 42분 · 답변할 질문 6건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그중 30분 이상은?',/답변할 질문 6건\. 30분 이상 1건\.$/);
   await closeWork();
   await lookup('그럼 1.5시간 미만은?',/답변할 질문 6건\. 90분 미만 6건\.$/);
   await closeWork();
   await lookup('그럼 0.5시간 이상은?',/답변할 질문 6건\. 30분 이상 1건\.$/);
   await closeWork();
   await lookup('그럼 10.5분 이하는?',/대기 시간은 1분 단위로 물어봐 주세요\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그럼 전체 대기 시간은?',/응답 대기 6건\. 최장 대기 42분 · 답변할 질문\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   Object.assign(json,await read(false));
   await lookup('그럼 질문은 몇 분째야?',/답변할 질문 6건\. SMART가 꺼져 있어 대기 시간을 확인할 수 없어요\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그럼 확인 못 한 건?',/답변할 질문 6건\. 대기 시간 미확인 6건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,reconnectBase+18);
   const kinds=[{responseKind:'approval'},{needsInput:true},{responseKind:'selection'},
    {startupBlock:'other'},{startupBlock:'login'},{queuedChatState:'uncertain'},{stallReason:{code:'check',label:'private'}}]
   const queue=Array.from({length:224},(_,i)=>({
    exited:null,id:i+1,...kinds[i%7],attentionSince:now-(i+1)*60000}))
   const large=require('../hud-brief')({terms:queue,attention:[],activeApiChats:[]},now)
   assert.equal(large.waitBuckets,undefined)
   assert.ok(Buffer.byteLength(JSON.stringify(large))<8192)
   delete json.waitBuckets;
   Object.assign(json,large);
   await lookup('허브 대기 시간이 30분 이상인 건 몇 건이야?',/응답 대기 224건\. 30분 이상 195건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그럼 시간 미확인은 몇 건이야?',/응답 대기 224건\. 대기 시간 미확인 0건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('허브 승인 대기랑 입력 대기는 각각 몇 건이야?',/승인 대기 32건\. 입력 대기 32건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그럼 각각 30분 이하는?',/승인 대기 32건\. 30분 이하 5건\. 입력 대기 32건\. 30분 이하 5건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그중 30분 미만은?',/승인 대기 32건\. 30분 미만 5건\. 입력 대기 32건\. 30분 미만 4건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,reconnectBase+23);
   await lookup('그럼 이십 분 이상은?',/승인 대기 32건\. 20분 이상 29건\. 입력 대기 32건\. 20분 이상 29건\.$/);
   await closeWork();
   await lookup('허브 대기 시간이 십 분 이상인 건 몇 건이야?',/응답 대기 224건\. 10분 이상 215건\.$/);
   await closeWork();
   await lookup('그럼 한 시간 오 분 미만은?',/응답 대기 224건\. 65분 미만 64건\.$/);
   await closeWork();
   await lookup('그럼 반 시간 넘은 건 몇 건이야?',/응답 대기 224건\. 30분 초과 194건\.$/);
   await closeWork();
   assert.equal(calls,reconnectBase+27);
   failure=true;
   await frame.locator('#draft').fill('그중에 승인과 선택은 각각 몇 건이야?');
   await frame.locator('#send').click();
   assert.equal(await form.getAttribute('data-sent'),null);
   await p.getByText(/허브와 Signal HUD Studio 연결/).first().waitFor();
   await closeWork();
   assert.equal(calls,reconnectBase+28);
   failure=false;
   await lookup('한 번 더 시도해 줘',/승인 대기 32건\. 30분 초과 27건\. 선택 대기 32건\. 30분 초과 28건\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   await lookup('그중 승인 요청은 몇 개야?',/승인 대기 32건\. 30분 초과 27건\.$/);
   await closeWork();
   await lookup('허브 대기 시간 미확인은 몇 건이야?',/응답 대기 224건\. 대기 시간 미확인 0건\.$/);
   await closeWork();
   await lookup('그중 입력 대기는?',/입력 대기 32건\. 대기 시간 미확인 0건\.$/);
   await closeWork();
   assert.equal(calls,reconnectBase+32);
   await lookup('허브 삼십 분 미만 대기 중인 작업은 몇 건이야?',/응답 대기 224건\. 30분 미만 29건\.$/);
   await closeWork();
   await lookup('그중에서 제일 오래된 건?',/30분 미만 29건\. 최장 대기 29분\.$/);
   await closeWork();
   await lookup('그중 승인과 입력은 각각 몇 분째야?',/승인 대기 32건\. 30분 미만 5건\. 최장 대기 29분\. 입력 대기 32건\. 30분 미만 4건\. 최장 대기 23분\.$/);
   assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await closeWork();
   assert.equal(calls,reconnectBase+35);
   await lookup('허브 대기 시간이 스무 분 미만인 건 몇 개야?',/^응답 대기 224건\. 20분 미만 19건\.$/);
   await closeWork();
   await lookup('그럼 백이십 분을 넘은 건?',/^응답 대기 224건\. 120분 초과 104건\.$/);
   await closeWork();
   await lookup('그럼 하루 이상은?',/^응답 대기 224건\. 1440분 이상 0건\.$/);
   await closeWork();
   await lookup('그럼 90초 미만은?',/^대기 시간은 1분 단위로 물어봐 주세요\.$/);
   await closeWork();
   await lookup('그럼 120초를 넘지 않은 건?',/^응답 대기 224건\. 2분 이하 2건\.$/);
   await closeWork();
   assert.equal(calls,reconnectBase+40);
   const mixed=[57,8,5,null].map((m,i)=>({id:i+1,exited:null,responseKind:'approval',attentionSince:m===null?undefined:now-m*60000}));
   delete json.waitTriples;
   Object.assign(json,brief({terms:mixed,attention:[],activeApiChats:[]},now));
   for(const [question,expected] of [
     ['허브 승인 대기 시간이 십 분 미만인 건 몇 건이야?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 대기 시간 미확인 1건\.$/],
     ['그럼 최소 몇 건이야?',/^승인 대기 4건\. 10분 미만 최소 2건\. 대기 시간 미확인 1건\.$/],
     ['그럼 최대 몇 건까지 가능해?',/^승인 대기 4건\. 10분 미만 최대 3건\. 대기 시간 미확인 1건\.$/],
     ['그중 대기 시간이 확인된 작업은 몇 건이야?',/^승인 대기 4건\. 대기 시간 확인 3건\. 10분 미만 최소 2건, 최대 3건\. 대기 시간 미확인 1건\.$/],
     ['그럼 제일 오래 기다린 건 몇 분째야?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 최장 대기 8분\. 대기 시간 미확인 1건\.$/],
     ['허브 승인 대기 시간이 확인된 작업은 몇 건이야?',/^승인 대기 4건\. 대기 시간 확인 3건\.$/],
     ['그럼 전체 대기 시간은?',/^응답 대기 4건\. 확인된 최장 대기 57분 · 승인 필요\. 대기 시간 미확인 1건\.$/]
   ]){
     await lookup(question,expected);
     assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
     await closeWork();
   }
   assert.equal(calls,reconnectBase+47);
   for(const [question,expected] of [
     ['허브 평균 대기 시간은?',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 미확인 1건\.$/],
     ['허브 승인 대기 시간 중앙값은?',/^승인 대기 4건\. 확인된 3건 기준 대기 시간 중앙값 8분\. 대기 시간 미확인 1건\.$/],
     ['그럼 최단 대기는?',/^승인 대기 4건\. 확인된 3건 기준 최단 대기 5분\. 대기 시간 미확인 1건\.$/],
     ['그럼 10분 미만인 작업의 평균 대기 시간은?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 2건 기준 평균 대기 6분 30초\. 대기 시간 미확인 1건\.$/],
     ['그럼 중앙값은?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 2건 기준 대기 시간 중앙값 6분 30초\. 대기 시간 미확인 1건\.$/],
     ['그럼 최소 몇 분이야?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 2건 기준 최단 대기 5분\. 대기 시간 미확인 1건\.$/],
     ['그럼 선택은요?',/^선택 대기 0건\.$/],
     ['그럼 전체는?',/^응답 대기 4건\. 확인된 3건 기준 최단 대기 5분\. 대기 시간 미확인 1건\.$/],
     ['그럼 승인과 선택은 각각 평균 몇 분이야?',/^승인 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 미확인 1건\. 선택 대기 0건\.$/],
     ['그중 미확인은?',/^승인 대기 4건\. 대기 시간 미확인 1건\. 선택 대기 0건\. 대기 시간 미확인 0건\.$/]
   ]){
     await lookup(question,expected);
     assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
     await closeWork();
   }
   assert.equal(calls,reconnectBase+57);
   for(const [question,expected] of [
     ['허브 평균 대기 시간과 중앙값 알려줘',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 중앙값 8분\. 대기 시간 미확인 1건\.$/],
     ['허브 승인 대기 시간 통계를 보여 줘',/^승인 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 중앙값 8분\. 최단 대기 5분\. 대기 시간 미확인 1건\.$/],
     ['그럼 10분 미만인 작업의 평균과 중앙값은?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 2건 기준 평균 대기 6분 30초\. 대기 시간 중앙값 6분 30초\. 대기 시간 미확인 1건\.$/],
     ['그럼 선택은요?',/^선택 대기 0건\.$/],
     ['그럼 전체는?',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 중앙값 8분\. 대기 시간 미확인 1건\.$/],
     ['허브 대기 시간 중앙값과 평균 알려줘',/^응답 대기 4건\. 확인된 3건 기준 대기 시간 중앙값 8분\. 평균 대기 23분 20초\. 대기 시간 미확인 1건\.$/],
     ['허브 승인과 선택은 각각 평균과 최단은?',/^승인 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 최단 대기 5분\. 대기 시간 미확인 1건\. 선택 대기 0건\.$/]
   ]){
     await lookup(question,expected);
     assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
     await closeWork();
   }
   assert.equal(calls,reconnectBase+64);
   for(const [question,expected] of [
     ['허브 대기 시간 평균이랑 중앙값이 어떻게 되나요?',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 중앙값 8분\. 대기 시간 미확인 1건\.$/],
     ['허브 대기 시간 평균이랑 최장 대기 시간은?',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 최장 대기 57분\. 대기 시간 미확인 1건\.$/],
     ['허브 대기 시간 최장과 최단은?',/^응답 대기 4건\. 확인된 3건 기준 최장 대기 57분\. 최단 대기 5분\. 대기 시간 미확인 1건\.$/],
     ['허브 대기 시간 평균과 중앙값, 최단과 최장도 부탁해',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 대기 시간 중앙값 8분\. 최단 대기 5분\. 최장 대기 57분\. 대기 시간 미확인 1건\.$/],
     ['허브 승인 대기 시간 최장과 평균은 몇 분인가요?',/^승인 대기 4건\. 확인된 3건 기준 최장 대기 57분\. 평균 대기 23분 20초\. 대기 시간 미확인 1건\.$/],
     ['그중 10분 미만인 작업의 평균과 최장은?',/^승인 대기 4건\. 10분 미만 최소 2건, 최대 3건\. 확인된 2건 기준 평균 대기 6분 30초\. 최장 대기 8분\. 대기 시간 미확인 1건\.$/],
     ['그럼 선택은요?',/^선택 대기 0건\.$/],
     ['그럼 전체는?',/^응답 대기 4건\. 확인된 3건 기준 평균 대기 23분 20초\. 최장 대기 57분\. 대기 시간 미확인 1건\.$/],
     ['허브 최장 대기 시간은 몇 분이야?',/^응답 대기 4건\. 확인된 최장 대기 57분 · 승인 필요\. 대기 시간 미확인 1건\.$/],
     ['그럼 최단과 최장은?',/^응답 대기 4건\. 확인된 3건 기준 최단 대기 5분\. 최장 대기 57분\. 대기 시간 미확인 1건\.$/]
   ]){
     await lookup(question,expected);
     assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
     await closeWork();
   }
   assert.equal(calls,reconnectBase+74);
   const unsupported='허브 대기 시간 평균과 표준편차도 알려줘';
   await frame.locator('#draft').fill(unsupported);
   await frame.locator('#send').click();
   await p.getByText('평균·중앙값·최단·최장 대기 시간을 물어봐 주세요. 질문은 보내지 않았어요.',{exact:true}).first().waitFor();
   assert.equal(await form.getAttribute('data-sent'),null);
   assert.equal(await frame.locator('#draft').inputValue(),unsupported);
   assert.equal(calls,reconnectBase+74);
   await lookup('허브 오늘 대기 시간 평균과 최장 알려줘',/대기 상태와 진행률은 현재 작업만/);
   assert.equal(await p.locator('[data-period=today]').getAttribute('aria-pressed'),'true');
   assert.match(await box.innerText(),/실행 성공\s+1건/);
   assert.doesNotMatch(await box.innerText(),/평균 대기|최장 대기/);
   await closeWork();
   await lookup('허브 오늘과 어제의 평균 대기 시간 비교해 줘',/대기 상태와 진행률은 현재 작업만/);
   assert.equal(await p.locator('[data-period=compare]').getAttribute('aria-pressed'),'true');
   assert.doesNotMatch(await box.innerText(),/평균 대기|최장 대기/);
   await closeWork();
   assert.equal(calls,reconnectBase+76);
   for(const n of [640,1100]){
     const terms=Array.from({length:n},(_,i)=>({
       exited:null,id:i+1,...kinds[n===640?0:i%7],attentionSince:now-(i+1)*60000}));
     delete json.waitStats;
     delete json.waitBuckets;
     delete json.waitTriples;
     Object.assign(json,brief({terms,attention:[],activeApiChats:[]},now));
     if(n===640){
       await lookup('허브 대기 시간 평균과 최장 알려줘',/^응답 대기 640건\. 평균 대기 320분 30초\. 최장 대기 640분\.$/);
       await closeWork();
       await frame.locator('#draft').fill('그럼 표준편차만');
       await frame.locator('#send').click();
       assert.equal(await frame.locator('#draft').inputValue(),'그럼 표준편차만');
       assert.equal(await form.getAttribute('data-sent'),null);
       assert.equal(calls,reconnectBase+77);
       await lookup('그럼 평균만',/^응답 대기 640건\. 평균 대기 320분 30초\.$/);
     }else{
       await lookup('그럼 중앙값과 최장은?',/^응답 대기 1100건\. 대기 시간 중앙값 550분 30초\. 최장 대기 1100분\.$/);
       await closeWork();
       await lookup('그럼 60분 이상인 작업의 평균과 최장은?',/최장 대기 1100분\. 평균 대기 · 시간 정보 부족으로 계산 불가\. 조건 확인 불가 \d+건\.$/);
     }
     assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth));
     await closeWork();
   }
   await lookup('허브 오늘 최대 대기 시간은?',/대기 상태와 진행률은 현재 작업만/);
   assert.equal(await p.locator('[data-period=today]').getAttribute('aria-pressed'),'true');
   assert.doesNotMatch(await box.innerText(),/최장 대기|1100분/);
   await closeWork();
   assert.equal(calls,reconnectBase+81);
   const paired=[12,20,4,2,18,6].map((m,i)=>({
    exited:null,id:i+1,responseKind:i%2?'selection':'approval',attentionSince:now-m*60000}))
   delete json.waitTriples
   Object.assign(json,brief({terms:paired,attention:[],activeApiChats:[]},now))
   let temporary=0
   for(const [question,expected] of [
    ['허브 승인과 선택 대기 시간 평균과 최장은?','승인 대기 3건. 평균 대기 11분 20초. 최장 대기 18분. 선택 대기 3건. 평균 대기 9분 20초. 최장 대기 20분.'],
    ['그럼 10분 이상인 작업의 평균과 최장은?','승인 대기 3건. 10분 이상 2건. 평균 대기 15분. 최장 대기 18분. 선택 대기 3건. 10분 이상 1건. 평균 대기 20분. 최장 대기 20분.'],
    ['그럼 둘 다 평균만','승인 대기 3건. 10분 이상 2건. 평균 대기 15분. 선택 대기 3건. 10분 이상 1건. 평균 대기 20분.'],
    ['그럼 선택 말고 승인만','승인 대기 3건. 10분 이상 2건. 평균 대기 15분.']
   ]){
    if(question==='그럼 둘 다 평균만')await p.route('**/hub-brief',r=>{
     assert.equal(r.request().method(),'POST')
     assert.equal(r.request().postData(),null)
     assert.equal(r.request().headers()['x-signal'],'1')
     assert.equal(r.request().headers()['x-studio'],'1')
     temporary++
     return r.fulfill({status:503,json:{error:'업무 현황을 읽을 수 없습니다.'}})
    },{times:1})
    await lookup(question,new RegExp('^'+expected.replaceAll('.','\\.')+'$'))
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await closeWork()
   }
   assert.equal(temporary,1)
   assert.equal(calls,reconnectBase+85);
   for(const [question,expected] of [
    ['허브 승인과 선택 대기 중 어느 쪽이 더 많아?','건수가 같아요. 승인 대기 3건. 선택 대기 3건.'],
    ['두 개 합치면 몇 건이야?','두 유형 합계 6건. 승인 대기 3건. 선택 대기 3건.'],
    ['그럼 둘 다 10분 이상인 건?','승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.'],
    ['그럼 둘 다 합계는?','두 유형 합계 3건. 승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.'],
    ['둘 중에 더 오래 기다린 건?','최장 대기가 더 긴 쪽 · 선택 대기. 승인 대기 3건. 10분 이상 2건. 최장 대기 18분. 선택 대기 3건. 10분 이상 1건. 최장 대기 20분.'],
    ['그럼 어느 쪽이 더 많아요?','건수가 더 많은 쪽 · 승인 대기. 승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.']
   ]){
    await lookup(question,new RegExp('^'+expected.replaceAll('.','\\.')+'$'))
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await closeWork()
   }
   for(const [question,day] of [['둘 다 어제는?','yesterday'],['그럼 둘 다 오늘은?','today']]){
    await lookup(question,/대기 상태와 진행률은 현재 작업만/)
    assert.equal(await p.locator('[data-period='+day+']').getAttribute('aria-pressed'),'true')
    assert.doesNotMatch(await box.innerText(),/최장 대기|두 유형 합계|더 많은 쪽/)
    await closeWork()
   }
   assert.equal(calls,reconnectBase+93);
   const secondsPair=[731,779,630].map((s,i)=>({
    exited:null,id:i+1,responseKind:i%2?'selection':'approval',attentionSince:now-s*1000}))
   Object.assign(json,brief({terms:secondsPair,attention:[],activeApiChats:[]},now))
   for(const [question,expected] of [
    ['허브 승인과 선택 대기 중 더 오래 기다린 건?','최장 대기가 더 긴 쪽 · 선택 대기. 승인 대기 2건. 최장 대기 12분 11초. 선택 대기 1건. 최장 대기 12분 59초.'],
    ['그럼 두 유형 차이는 몇 초야?','최장 대기 차이 48초. 승인 대기 2건. 최장 대기 12분 11초. 선택 대기 1건. 최장 대기 12분 59초.'],
    ['둘 중 더 짧은 쪽은?','최장 대기가 더 짧은 쪽 · 승인 대기. 승인 대기 2건. 최장 대기 12분 11초. 선택 대기 1건. 최장 대기 12분 59초.'],
    ['그럼 둘 다 10분 이상인 건?','승인 대기 2건. 10분 이상 2건. 선택 대기 1건. 10분 이상 1건.'],
    ['둘 중 더 적은 쪽은?','건수가 더 적은 쪽 · 선택 대기. 승인 대기 2건. 10분 이상 2건. 선택 대기 1건. 10분 이상 1건.'],
    ['그럼 몇 건 차이야?','건수 차이 1건. 승인 대기 2건. 10분 이상 2건. 선택 대기 1건. 10분 이상 1건.'],
    ['그럼 둘 다 12분 이상인 건?','승인 대기 2건. 12분 이상 1건. 선택 대기 1건. 12분 이상 1건.'],
    ['그럼 차이는 몇 초야?','최장 대기 차이 48초. 승인 대기 2건. 12분 이상 1건. 최장 대기 12분 11초. 선택 대기 1건. 12분 이상 1건. 최장 대기 12분 59초.']
   ]){
    await lookup(question,new RegExp('^'+expected.replaceAll('.','\\.')+'$'))
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await closeWork()
   }
   assert.equal(calls,reconnectBase+101);
   for(const [question,expected] of [
    ['허브 승인과 선택 대기 시간 평균은?','승인 대기 2건. 평균 대기 11분 20초. 선택 대기 1건. 평균 대기 12분 59초.'],
    ['그럼 차이는?','평균 대기 · 차이 1분 39초. 승인 대기 2건. 평균 대기 11분 20초. 선택 대기 1건. 평균 대기 12분 59초.'],
    ['그럼 최단은 몇 초 차이나?','최단 대기 · 차이 149초. 승인 대기 2건. 최단 대기 10분 30초. 선택 대기 1건. 최단 대기 12분 59초.']
   ]){
    await lookup(question,new RegExp('^'+expected.replaceAll('.','\\.')+'$'))
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await closeWork()
   }
   assert.equal(calls,reconnectBase+104);
   for(const [question,expected] of [
    ['허브 승인과 선택 대기 10분 이상인 건 몇 건 차이야?','건수 차이 1건. 승인 대기 2건. 10분 이상 2건. 선택 대기 1건. 10분 이상 1건.'],
    ['그럼 12분 이상인 건 몇 건 차이야?','건수 차이 0건. 승인 대기 2건. 12분 이상 1건. 선택 대기 1건. 12분 이상 1건.'],
    ['그럼 10분 이상인 건 몇 초 차이야?','최장 대기 차이 48초. 승인 대기 2건. 10분 이상 2건. 최장 대기 12분 11초. 선택 대기 1건. 10분 이상 1건. 최장 대기 12분 59초.'],
    ['그럼 10분 이상인 작업의 평균 차이는?','평균 대기 · 차이 1분 39초. 승인 대기 2건. 10분 이상 2건. 평균 대기 11분 20초. 선택 대기 1건. 10분 이상 1건. 평균 대기 12분 59초.'],
    ['그럼 10분 이상인 작업 중에 선택과 승인 몇 건 차이야?','건수 차이 1건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.'],
    ['그럼 10분 이상인 거 합치면 몇 건이야?','두 유형 합계 3건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.'],
    ['그럼 두 유형 차이 다시 알려줘','건수 차이 1건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.']
   ]){
    await lookup(question,new RegExp('^'+expected.replaceAll('.','\\.')+'$'))
    assert(await box.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await closeWork()
   }
   assert.equal(calls,reconnectBase+111);
   assert.deepEqual(errors,[]);
   console.log('PASS work drawer',width);
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
