// Run with the extracted APK fixture from Signal HUD relay/phone/Verify-Work.ps1.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {mobile,dir}=require('./hud-phone-fixture.cjs')
;(async()=>{
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
 for(const width of [360,412]){
 console.log('checking',width+'px')
 const p=await b.newPage({viewport:{width,height:800},isMobile:true,hasTouch:true,locale:'ko-KR'})
 p.setDefaultTimeout(4800)
 const {brief,calls,errors,failNext}=await mobile(p)
 await p.waitForFunction(()=>!!window.hudPanel)
 await p.evaluate(()=>window.hudPanel(true))
 await p.locator('#micState').tap()
 const link=text=>p.waitForFunction(t=>document.querySelector('#hudFacts dd').textContent===t,text)
 await link('연결됨')
 await p.route('**/health',r=>r.abort(),{times:1})
 assert.equal(await p.evaluate(()=>{
  window.dispatchEvent(new Event('offline'))
  return document.querySelector('#hudFacts dd').textContent
 }),'확인 중')
 await link('연결 끊김')
 await p.evaluate(()=>window.dispatchEvent(new Event('online')))
 await link('연결됨')
 if(width===412)failNext()
 await p.locator('#hudWork summary').tap()
 if(width===412){
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('조회 실패'))
  const days=brief.days
  brief.days={...days,today:null}
  await p.evaluate(()=>{
   document.querySelector('#hudWork [data-kind=today]').click()
   document.querySelector('#hudWork [data-kind=yesterday]').click()
  })
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('어제 일부 기록 기준 실행 성공 6건'))
  assert.equal(await p.locator('[data-kind=yesterday]').getAttribute('aria-pressed'),'true')
  await p.locator('[data-kind=all]').tap()
  assert.equal(calls.filter(c=>c==='brief').length,2)
  await p.locator('[data-kind=today]').tap()
  assert.match(await p.locator('#hudWork p').innerText(),/오늘 업무 기록을 가져오지 못/)
  assert.equal(calls.filter(c=>c==='brief').length,2)
  brief.days=days
  await p.locator('[data-kind=today]').tap()
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('오늘 실행 성공 3건'))
  await p.locator('[data-kind=today]').tap()
  await p.locator('[data-kind=all]').tap()
  assert.equal(calls.filter(c=>c==='brief').length,3)
 }
 await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('승인 필요'))
 await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('46%'))
 if(width===360){
   brief.items.busy[0].percent=64
   await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('64%'),null,{timeout:37500})
   assert.equal(calls.filter(c=>c==='brief').length,2)
   brief.items.busy[0].percent=46
 }
 {
  const total=()=>calls.filter(c=>c==='brief').length
  const start=total(),{counts,items}=brief
  Object.assign(brief,{liveUnavailable:true,counts:{},items:{}})
  await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('현재 업무 현황을 불러오지 못했어요'))
  assert.doesNotMatch(await p.locator('#hudWork p').innerText(),/0건|46%|64%/)
  await p.locator('[data-kind=today]').tap()
  assert.match(await p.locator('#hudWork p').innerText(),/오늘 실행 성공 3건/)
  await p.locator('[data-kind=compare]').tap()
  assert.match(await p.locator('#hudWork p').innerText(),/어제 일부 기록 기준 실행 성공 6건.*오늘 실행 성공 3건/)
  await p.locator('[data-kind=all]').tap()
  assert.equal(total(),start+1)
  Object.assign(brief,{counts,items})
  delete brief.liveUnavailable
  await p.locator('[data-kind=all]').tap()
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('46%'))
  assert.equal(total(),start+2)
 }
 const before=calls.filter(c=>c==='brief').length
 await p.locator('[data-kind=all]').focus()
 await p.keyboard.press('Tab')
 await p.keyboard.press('Enter')
 assert(await p.locator('[data-kind=today]').evaluate(el=>{
  const s=getComputedStyle(el)
  return el.matches(':focus-visible')&&el.getAttribute('aria-pressed')==='true'&&
   s.outlineStyle!=='none'&&s.outlineColor!==s.backgroundColor&&s.color!==s.backgroundColor&&
   !el.getAnimations().some(a=>['color','background-color'].includes(a.transitionProperty))
 }))
 await p.keyboard.press('Shift+Tab')
 await p.keyboard.press('Enter')
 assert.equal(await p.locator('[data-kind=all]').getAttribute('aria-pressed'),'true')
 await p.locator('[data-kind=today]').tap()
 assert.match(await p.locator('#hudWork p').innerText(),/실행 성공 3건/)
 await p.locator('[data-kind=yesterday]').tap()
 assert.match(await p.locator('#hudWork p').innerText(),/일부 기록 기준 실행 성공 6건/)
 const compare=p.locator('[data-kind=compare]')
 await p.keyboard.press('Tab')
 assert(await compare.evaluate(n=>n===document.activeElement&&n.matches(':focus-visible')))
 await p.keyboard.press('Enter')
 assert.equal(await compare.getAttribute('aria-pressed'),'true')
 assert.match(await p.locator('#hudWork p').innerText(),/^어제 일부 기록 기준 실행 성공 6건.*건너뜀 0건.*오늘 실행 성공 3건/)
 assert(await p.locator('#hudWork [data-kind]').evaluateAll(items=>
  items.length===4&&items.every(b=>b.scrollWidth<=b.clientWidth&&b.getBoundingClientRect().height>=44)))
 assert.equal(calls.filter(c=>c==='brief').length,before)
 await p.locator('[data-kind=yesterday]').tap()
 assert(await p.locator('#hudWork').evaluate(n=>n.scrollWidth<=n.clientWidth))
 await p.screenshot({path:dir+'days'+width+'.png'})
 await p.locator('#hudWork > button').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('실행 성공 6건'))
 assert.equal(calls.filter(c=>c==='brief').length,before)
 await p.locator('#hudType').tap()
 const q='그럼 어제는 몇 건이야?'
 await p.locator('#draft').fill(q)
 failNext()
 await p.locator('#send').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('불러오지 못'))
 assert.equal(await p.locator('#draft').inputValue(),q)
 await p.locator('#send').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('8건을 집계'))
 assert.equal(calls.filter(c=>c==='brief').length,before+2)
 const days=brief.days
 try{
  brief.days=undefined
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill(q)
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('가져오지 못'))
  assert.equal(await p.locator('#draft').inputValue(),q)
  assert(await p.locator('#hint').evaluate(n=>n.scrollHeight<=n.clientHeight&&n.scrollWidth<=n.clientWidth))
 }finally{brief.days=days}
 await p.locator('#send').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('8건을 집계'))
 assert.equal(await p.locator('#draft').inputValue(),'')
 assert.equal(calls.filter(c=>c==='brief').length,before+4)
 {
  const {counts,items}=brief
  Object.assign(brief,{liveUnavailable:true,counts:{},items:{}})
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill('허브 오늘 업무 요약')
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('오늘 실행 성공 3건'))
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill('그럼 지금 진행률은?')
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('현재 업무 현황을 불러오지 못했어요'))
  assert.equal(await p.locator('#draft').inputValue(),'그럼 지금 진행률은?')
  assert.equal(calls.filter(c=>c==='npu').length,0)
  Object.assign(brief,{counts,items})
  delete brief.liveUnavailable
  await p.locator('#draft').fill('다시 불러 줘')
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('46%'))
  assert.equal(await p.locator('#draft').inputValue(),'')
  assert.equal(calls.filter(c=>c==='brief').length,before+7)
  assert.equal(calls.filter(c=>c==='npu').length,0)
  for(const [q,expected] of [
   ['그럼 어제 거 다시 불러 줘','어제 일부 기록 기준 실행 성공 6건,'],
   ['그중에서 성공한 건 몇 개야?','어제 일부 기록 기준 실행 성공 6건.'],
   ['그럼 오늘은?','오늘 실행 성공 3건.'],
   ['오늘 말고 어제 걸로 다시 불러 줘','어제 일부 기록 기준 실행 성공 6건,']
  ]){
   await p.locator('#hudType').tap()
   await p.locator('#draft').fill(q)
   await p.locator('#send').tap()
   await p.waitForFunction(t=>document.querySelector('#hint').textContent.startsWith(t),expected)
   assert.equal(await p.locator('#draft').inputValue(),'')
   if(expected.endsWith('.'))assert.equal(await p.locator('#hint').innerText(),expected)
  }
  assert.equal(calls.filter(c=>c==='brief').length,before+11)
  assert.equal(calls.filter(c=>c==='npu').length,0)
 }
 await p.locator('#hudType').tap()
 await p.locator('#draft').fill('허브에서 뭐부터 확인할까?')
 await p.locator('#send').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('휴대폰 추천'))
 assert.equal(await p.locator('#draft').inputValue(),'')
 await p.evaluate(()=>window.labVoice(new Int16Array(40000),false,{frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=> '허브 업무 정리해 줘'}}))
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('진행 중'))
 brief.items.busy[0].percent=79
 await p.evaluate(()=>window.labVoice(new Int16Array(40000),false,{frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=> '아까랑 뭐가 달라졌어?'}}))
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('46%에서 79%'))
 brief.items.busy[0].percent=46
 await p.screenshot({path:dir+'delta'+width+'.png'})
 {
  const base=brief.items.busy,start=calls.filter(c=>c==='brief').length
  const a={...base[0],term:'765432',percent:42},c={...base[0],term:'432156',percent:61}
  const hint=p.locator('#hint')
  brief.counts.busy=2
  brief.items.busy=[a,c]
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill('각각 몇 퍼센트야?')
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('61%'))
  assert.match(await hint.innerText(),/1번 작업.*42%.*2번 작업.*61%/)
  brief.items.busy.reverse()
  a.percent=c.percent=78
  const say=q=>p.evaluate(q=>window.labVoice(new Int16Array(40000),false,
   {frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=>q}}),q)
  failNext()
  await say('작업별로 비교해 줘')
  assert.match(await hint.innerText(),/불러오지 못/)
  await say('다시 시도해 줘')
  assert.match(await hint.innerText(),/1번 작업.*42%에서 78%.*2번 작업.*61%에서 78%/)
  assert.doesNotMatch(await hint.innerText(),/765432|432156/)
  assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
  c.percent=84
  await say('그럼 2번 작업은?')
  assert.equal(await hint.innerText(),'2번 작업의 진행률은 84%.')
  c.startedAt++
  c.percent=5
  await say('두 번째 작업은 얼마나 올랐어?')
  assert.match(await hint.innerText(),/2번 작업을 확인할 수 없어요/)
  assert.doesNotMatch(await hint.innerText(),/%/)
  await say('어제 각각 몇 퍼센트였어?')
  assert.match(await hint.innerText(),/진행률은 현재 작업만.*어제 일부 기록 기준/)
  assert.doesNotMatch(await hint.innerText(),/%/)
  assert.equal(calls.filter(c=>c==='brief').length,start+6)
  await say('오늘이랑 어제 각각 몇 건이야?')
  assert.match(await hint.innerText(),/어제 일부 기록 기준 실행 성공 6건.*오늘 실행 성공 3건/)
  assert.doesNotMatch(await hint.innerText(),/%/)
  assert.equal(calls.filter(c=>c==='brief').length,start+7)
  assert.equal(calls.filter(c=>c==='npu').length,1)
  if(width===360){
   await say('허브 진행률 알려 줘')
   await p.locator('#hudType').tap()
   const draft=p.locator('#draft')
   await draft.fill('2번 작업은?')
   c.startedAt++
   c.percent=92
   await p.locator('#micState').tap()
   await p.locator('#hudWork summary').tap()
   await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('92%'))
   await p.locator('#hudWork > button').tap()
   await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('92%'))
   if(await p.locator('#hudType').getAttribute('aria-expanded')!=='true')await p.locator('#hudType').tap()
   assert.equal(await draft.inputValue(),'2번 작업은?')
   await p.locator('#send').tap()
   await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('입력한 번호'))
   assert.doesNotMatch(await hint.innerText(),/%/)
   assert.equal(calls.filter(c=>c==='brief').length,start+9)
   assert.equal(calls.filter(c=>c==='npu').length,1)
  }
  brief.items.busy=base
  brief.counts.busy=1
  const prior=calls.filter(c=>c==='brief').length
  await say('허브 어제 업무 요약')
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill('오늘 지금까지 몇 건 성공했어?')
  failNext()
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('불러오지 못'))
  assert.equal(await p.locator('#draft').inputValue(),'오늘 지금까지 몇 건 성공했어?')
  await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  await p.locator('#draft').fill('다시 시도해 줘')
  await p.locator('#send').tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('오늘 실행 성공 3건'))
  assert.doesNotMatch(await hint.innerText(),/어제|6건/)
  await say('어제보다 오늘 성공이 몇 건 늘었어?')
  assert.match(await hint.innerText(),/일부 기록만 있어 정확한 차이를 알 수 없어요/)
  assert.doesNotMatch(await hint.innerText(),/늘었어요|줄었어요|모두/)
  const yesterday=brief.days.yesterday
  try{
   brief.days.yesterday={...yesterday,partial:false}
   await say('어제보다 오늘 성공이 몇 건 늘었어?')
   assert.equal(await hint.innerText(),'실행 성공은 어제 6건, 오늘 3건으로 3건 줄었어요.')
   brief.days.yesterday=brief.days.today
   await say('오늘 산출물은 어제보다 몇 개 늘었어?')
   assert.match(await hint.innerText(),/어제 업무 기록을 가져오지 못했어요/)
   assert.doesNotMatch(await hint.innerText(),/늘었어요|줄었어요|모두/)
   brief.days.yesterday={...yesterday,partial:false}
   await say('재시도')
   assert.equal(await hint.innerText(),'산출물은 어제 3건, 오늘 2건으로 1건 줄었어요.')
  }finally{brief.days.yesterday=yesterday}
  assert.equal(calls.filter(c=>c==='brief').length,prior+7)
  assert.equal(calls.filter(c=>c==='npu').length,1)
  if(width===412){
   const draft=p.locator('#draft'),send=p.locator('#send')
   for(const manual of [false,true]){
    let release
    const held=new Promise(done=>release=done)
    await p.route('**/hub-brief',release,{times:1})
    await p.locator('#hudType').tap()
    await draft.fill('허브 오늘 업무 요약')
    await Promise.all([p.waitForRequest('**/hub-brief'),send.tap()])
    const previous=await held
    assert.equal(previous.request().postData(),null)
    if(manual){
     await draft.fill('다시 시도해 줘')
     await send.tap()
    }else{
     await p.evaluate(()=>window.dispatchEvent(new Event('offline')))
     assert.equal(await draft.inputValue(),'허브 오늘 업무 요약')
     await p.evaluate(()=>{for(let i=0;i<3;i++)window.dispatchEvent(new Event('online'))})
    }
    await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('오늘 실행 성공 3건')&&
     !document.querySelector('#draft').value)
    await previous.fulfill({status:503,json:{}})
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    assert.match(await hint.innerText(),/^오늘 실행 성공 3건/)
    assert.equal(calls.filter(c=>c==='brief').length,prior+(manual?9:8))
    assert.equal(calls.filter(c=>c==='npu').length,1)
   }
   // The network dropped before the user submitted this question.
   await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:false,configurable:true}))
   await p.route('**/hub-brief',async r=>{
    assert.equal(r.request().postData(),null)
    await r.abort('internetdisconnected')
   },{times:1})
   await p.locator('#hudType').tap()
   await draft.fill('허브 어제 업무 요약')
   await send.tap()
   await p.waitForFunction(()=>document.querySelector('#hint').textContent==='어제 업무 · 재연결 대기 중')
   assert.equal(await draft.inputValue(),'허브 어제 업무 요약')
   assert.equal(calls.filter(c=>c==='brief').length,prior+9)
   await p.evaluate(()=>{
    delete navigator.onLine
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('online'))
   })
   await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('어제 일부 기록 기준 실행 성공 6건')&&
    !document.querySelector('#draft').value)
   assert.equal(calls.filter(c=>c==='brief').length,prior+10)
   assert.equal(calls.filter(c=>c==='npu').length,1)
   assert.equal(await p.locator('#write').getAttribute('data-sent'),null)
  }
 }
 {
  const prior=calls.filter(c=>c==='brief').length
  const say=q=>p.evaluate(q=>window.labVoice(new Int16Array(40000),false,
   {frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=>q}}),q)
  const hint=p.locator('#hint')
  await say('허브 어제 말고 오늘 업무 알려 줘')
  assert.match(await hint.innerText(),/^오늘 실행 성공 3건/)
  assert.doesNotMatch(await hint.innerText(),/어제|6건/)
  failNext()
  await say('아니 오늘이 아니라 어제는요?')
  assert.match(await hint.innerText(),/불러오지 못/)
  await say('다시 시도해 줘')
  assert.match(await hint.innerText(),/^어제 일부 기록 기준 실행 성공 6건/)
  await say('그럼 건너뛴 건?')
  assert.match(await hint.innerText(),/^어제 일부 기록 기준.*건너뜀 0건/)
  assert.doesNotMatch(await hint.innerText(),/오늘/)
  assert.equal(calls.filter(c=>c==='brief').length,prior+4)
  assert.equal(calls.filter(c=>c==='npu').length,1)
 }
 {
  const start=calls.filter(c=>c==='brief').length
  let release
  const held=new Promise(done=>release=done)
  await p.route('**/hub-brief',release,{times:1})
  await p.locator('#hudType').tap()
  await p.locator('#draft').fill('허브 오늘 업무 요약')
  await p.locator('#send').tap()
  const pending=await held
  assert.equal(pending.request().postData(),null)
  await p.locator('#micState').tap()
  await p.locator('#hudWork summary').tap()
  await p.waitForFunction(()=>document.querySelector('#hudWork p').textContent.includes('승인 필요'))
  const summary=p.locator('#hudWork > button')
  assert(await summary.isDisabled())
  assert.equal(await summary.innerText(),'요청 처리 중…')
  await p.locator('[data-kind=compare]').tap()
  await pending.fulfill({json:brief})
  await p.waitForFunction(()=>!document.querySelector('#draft').value)
  assert(await summary.isEnabled())
  assert.equal(await summary.innerText(),'허브 업무 요약')
  await summary.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('어제 일부 기록'))
  assert.match(await p.locator('#hint').innerText(),/^어제 일부 기록 기준 실행 성공 6건.*오늘 실행 성공 3건/)
  assert.equal(calls.filter(c=>c==='brief').length,start+1)
  assert.equal(calls.filter(c=>c==='npu').length,1)
 }
 {
  const start=calls.filter(c=>c==='brief').length
  const say=q=>p.evaluate(q=>window.labVoice(new Int16Array(40000),false,
   {frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=>q}}),q)
  const hint=p.locator('#hint'),yesterday=brief.days.yesterday
  try{
   await say('허브 오늘보다 어제 성공이 몇 건 더 많아?')
   assert.match(await hint.innerText(),/일부 기록/)
   assert.doesNotMatch(await hint.innerText(),/더 많|더 적|모두/)
   brief.days.yesterday={...yesterday,partial:false}
   await say('어제 성공 건수는 오늘보다 얼마나 더 적었어?')
   assert.match(await hint.innerText(),/실행 성공은 오늘 3건, 어제 6건으로 어제가 3건 더 많았어요/)
   failNext()
   await say('그럼 실패는?')
   assert.match(await hint.innerText(),/불러오지 못/)
   await say('다시 시도해 줘')
   assert.match(await hint.innerText(),/실패 또는 확인 필요는 오늘 1건, 어제 2건으로 어제가 1건 더 많았어요/)
   await say('반대로 비교해 줘')
   assert.match(await hint.innerText(),/실패 또는 확인 필요는 어제 2건, 오늘 1건으로 1건 줄었어요/)
   await say('산출물은 몇 개 차이야?')
   assert.match(await hint.innerText(),/산출물은 어제 3건, 오늘 2건으로 1건 줄었어요/)
   assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
   assert.equal(calls.filter(c=>c==='brief').length,start+6)
   assert.equal(calls.filter(c=>c==='npu').length,1)
  }finally{brief.days.yesterday=yesterday}
 }
 {
  const start=calls.filter(c=>c==='brief').length
  const say=q=>p.evaluate(q=>window.labVoice(new Int16Array(40000),false,
   {frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=>q}}),q)
  const hint=p.locator('#hint'),waitingRows=brief.items.wait
  try{
   brief.items.wait=[{label:'승인 필요',minutes:27}]
   await say('허브 응답 대기 중인 작업이 몇 건이야?')
   assert.match(await hint.innerText(),/응답 대기 1건/)
   await say('그럼 몇 분째야?')
   assert.match(await hint.innerText(),/최장 대기 27분 · 승인 필요/)
   failNext()
   await say('가장 오래 대기한 작업은 몇 분째야?')
   assert.match(await hint.innerText(),/불러오지 못/)
   brief.items.wait[0].minutes=32
   await say('다시 시도해 줘')
   assert.match(await hint.innerText(),/최장 대기 32분 · 승인 필요/)
   assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
   assert.equal(calls.filter(c=>c==='brief').length,start+4)
   assert.equal(calls.filter(c=>c==='npu').length,1)
  }finally{brief.items.wait=waitingRows}
  const savedTotals={deliveryCount:brief.deliveryCount,startupCount:brief.startupCount,statusCount:brief.statusCount,
    answerCount:brief.answerCount,questionCount:brief.questionCount,waitTimes:brief.waitTimes,approvalCount:brief.approvalCount,selectionCount:brief.selectionCount,
    loginCount:brief.loginCount,inputCount:brief.inputCount}
  try{
   brief.counts.wait=7
   brief.items.wait=Array.from({length:4},()=>({label:'입력 필요'}))
   brief.approvalCount=2
   brief.inputCount=4
   await say('허브 승인이 필요한 작업은 몇 건이야?')
   assert.equal(await hint.innerText(),'승인 대기 2건.')
   delete brief.approvalCount
   await say('그럼 승인 대기는 몇 건이야?')
   assert.equal(await hint.innerText(),'전체 승인 대기 건수는 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
   assert.equal(calls.filter(c=>c==='brief').length,start+6)
   assert.equal(calls.filter(c=>c==='npu').length,1)
   Object.assign(brief,{approvalCount:1,selectionCount:2,loginCount:3,inputCount:4})
   brief.counts.wait=10
   await say('허브 선택 대기 건수만 알려 줘')
   assert.equal(await hint.innerText(),'선택 대기 2건.')
   failNext()
   await say('그럼 로그인은?')
   assert.match(await hint.innerText(),/불러오지 못/)
   await say('다시 시도해 줘')
   assert.equal(await hint.innerText(),'로그인 대기 3건.')
   await say('그럼 입력도?')
   assert.equal(await hint.innerText(),'입력 대기 4건.')
   await say('지금 왜 대기 중이야?')
   assert.match(await hint.innerText(),/입력 필요 4건, 승인 필요 1건, 선택 필요 2건, 로그인 필요 3건/)
   assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
   delete brief.selectionCount
   await say('그럼 선택은요?')
   assert.equal(await hint.innerText(),'전체 선택 대기 건수는 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
   await say('어제보다 오늘 선택 대기가 몇 건 더 많아?')
   assert.match(await hint.innerText(),/대기 상태와 진행률은 현재 작업만 확인/)
   assert.doesNotMatch(await hint.innerText(),/선택 대기|입력 대기|로그인 대기/)
   assert.equal(calls.filter(c=>c==='brief').length,start+13)
   await say('허브에서 내가 승인해야 할 작업이 몇 건이야?')
   assert.equal(await hint.innerText(),'승인 대기 1건.')
   await say('그럼 내가 로그인해야 하는 건 몇 개야?')
   assert.equal(await hint.innerText(),'로그인 대기 3건.')
   assert.equal(calls.filter(c=>c==='brief').length,start+15)
   brief.waitTimes={login:{known:2,longest:27},approval:{known:1,longest:6}}
   await say('그럼 몇 분째야?')
   assert.equal(await hint.innerText(),'확인된 최장 대기 27분 · 로그인 대기 3건. 대기 시간 미확인 1건.')
   await say('그럼 승인은?')
   assert.equal(await hint.innerText(),'최장 대기 6분 · 승인 대기 1건.')
   await say('허브에서 내가 입력해야 하는 작업은 몇 분째야?')
   assert.equal(await hint.innerText(),'입력 대기 4건. 대기 시간을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
   assert.equal(calls.filter(c=>c==='brief').length,start+18)
   brief.counts.wait=13
   Object.assign(brief,{answerCount:2,questionCount:1,selectionCount:2})
   await say('허브 답변이 필요한 작업은 몇 건이야?')
   assert.equal(await hint.innerText(),'답변 필요 2건.')
   await say('그럼 내가 답해야 할 질문은 몇 개야?')
   assert.equal(await hint.innerText(),'답변할 질문 1건.')
   await say('그럼 읽지 않은 답변은 몇 건이야?')
   assert.equal(await hint.innerText(),'새 답변 1건.')
   assert.equal(calls.filter(c=>c==='brief').length,start+21)
   brief.counts.wait=17
   delete brief.deliveryCount
   await say('허브 전송 확인이 필요한 작업은 몇 건이야?')
   assert.equal(await hint.innerText(),'세부 상태 확인 불가. 잠시 후 다시 시도해 주세요.')
   Object.assign(brief,{deliveryCount:2,startupCount:1,statusCount:1})
   await say('다시 시도해 줘')
   assert.equal(await hint.innerText(),'전송 확인 2건.')
   await say('그럼 몇 분째야?')
   assert.equal(await hint.innerText(),'전송 확인 2건. 대기 시간을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
   brief.waitTimes={delivery:{known:1,longest:12},startup:{known:1,longest:0}}
   await say('재시도')
   assert.equal(await hint.innerText(),'확인된 최장 대기 12분 · 전송 확인 2건. 대기 시간 미확인 1건.')
   await say('그럼 시작 확인은?')
   assert.equal(await hint.innerText(),'최장 대기 1분 미만 · 시작 확인 1건.')
   await say('상태 확인이 필요한 작업은 몇 개야?')
   assert.equal(await hint.innerText(),'상태 확인 1건.')
   assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
   assert.equal(calls.filter(c=>c==='brief').length,start+27)
   brief.items.wait[0].minutes=37
   await say('허브에서 내가 답해야 할 질문은 몇 건인지 알려 줘')
   assert.equal(await hint.innerText(),'답변할 질문 1건.')
   await say('그럼 대기 시간은?')
   assert.equal(await hint.innerText(),'답변할 질문 1건. 대기 시간을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
   await say('그럼 몇 건이야?')
   assert.equal(await hint.innerText(),'답변할 질문 1건.')
   assert.equal(calls.filter(c=>c==='brief').length,start+30)
   await say('허브 승인 대기랑 로그인 대기는 각각 몇 건이야?')
   assert.equal(await hint.innerText(),'승인 대기 1건. 로그인 대기 3건.')
   await say('전송 확인이랑 시작 확인은 각각 몇 건이야?')
   assert.equal(await hint.innerText(),'전송 확인 2건. 시작 확인 1건.')
   await say('그럼 각각 몇 분째야?')
   assert.equal(await hint.innerText(),'확인된 최장 대기 12분 · 전송 확인 2건. 대기 시간 미확인 1건. 최장 대기 1분 미만 · 시작 확인 1건.')
   assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
   assert.equal(calls.filter(c=>c==='brief').length,start+33)
   brief.waitTimes.question={known:1,longest:7}
   await say('허브 내가 답해야 할 질문은 몇 건이야?')
   assert.equal(await hint.innerText(),'답변할 질문 1건.')
   await say('그럼 대기한 지 얼마나 됐어?')
   assert.equal(await hint.innerText(),'최장 대기 7분 · 답변할 질문 1건.')
   await say('그중에 가장 오래된 건?')
   assert.equal(await hint.innerText(),'최장 대기 7분 · 답변할 질문 1건.')
   await say('전체 대기 시간은?')
   assert.equal(await hint.innerText(),'응답 대기 17건. 확인된 최장 대기 37분 · 입력 필요.')
   assert.equal(calls.filter(c=>c==='brief').length,start+37)
   await say('허브에서 지금 답변할 질문이 있나요?')
   assert.equal(await hint.innerText(),'답변할 질문 1건.')
   await say('그럼 안 읽은 답변 남았어?')
   assert.equal(await hint.innerText(),'새 답변 1건.')
   await say('그럼 확인할 알림이 있어?')
   assert.equal(await hint.innerText(),'확인할 알림 0건.')
   await say('전송 확인할 거 있어?')
   assert.equal(await hint.innerText(),'전송 확인 2건.')
   assert.equal(calls.filter(c=>c==='brief').length,start+41)
   const saved={...brief},now=Date.now()
   const terms=[1200001,600123,600000,500123,300098,123456,0,null].map((age,i)=>({
    id:i+1,exited:null,...(i<3?{responseKind:'approval'}:{needsInput:true}),attentionSince:age==null?null:now-age}))
   try{
    Object.assign(brief,require('../hud-brief')({terms,attention:[],activeApiChats:[]},now))
    await say('허브 대기 시간이 10분 이상인 작업은 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 8건. 10분 이상 최소 3건, 최대 4건. 대기 시간 미확인 1건.')
    await say('그중에 10분 넘은 건?')
    assert.equal(await hint.innerText(),'응답 대기 8건. 10분 초과 최소 2건, 최대 3건. 대기 시간 미확인 1건.')
    await say('그럼 5분 이상은?')
    assert.equal(await hint.innerText(),'응답 대기 8건. 5분 이상 최소 5건, 최대 6건. 대기 시간 미확인 1건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    assert.equal(calls.filter(c=>c==='brief').length,start+44)
    await say('허브 승인 대기랑 입력 대기는 각각 몇 건이야?')
    assert.equal(await hint.innerText(),'승인 대기 3건. 입력 대기 5건.')
    await say('그럼 각각 10분 이상은?')
    assert.equal(await hint.innerText(),'승인 대기 3건. 10분 이상 3건. 입력 대기 5건. 10분 이상 최대 1건. 대기 시간 미확인 1건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    assert.equal(calls.filter(c=>c==='brief').length,start+46)
    await say('그럼 시간 미확인은 몇 건이야?')
    assert.equal(await hint.innerText(),'승인 대기 3건. 대기 시간 미확인 0건. 입력 대기 5건. 대기 시간 미확인 1건.')
    const attention=Array.from({length:6},(_,i)=>({kind:'structured',id:'q'+i}))
    const read=async enabled=>require('../hud-brief').read(async path=>{
     if(path==='/api/overview')return {terms:[],attention,activeApiChats:[]}
     if(path==='/api/work-summary')return null
     const key=path.split('sessionId=')[1],i=Number(key.slice(1))
     return {key,available:true,enabled,currentId:'active',recent:[{
      requestId:'active',channel:'structured',status:'waiting',startedAt:now-3600000,
      waitingSince:now-(i===4?42:i+1)*60000}]}
    })
    Object.assign(brief,await read(true))
    await say('허브 질문 대기 시간은?')
    assert.equal(await hint.innerText(),'최장 대기 42분 · 답변할 질문 6건.')
    await say('그중 30분 이상은?')
    assert.equal(await hint.innerText(),'답변할 질문 6건. 30분 이상 1건.')
    await say('그럼 1.5시간 미만은?')
    assert.equal(await hint.innerText(),'답변할 질문 6건. 90분 미만 6건.')
    await say('그럼 0.5시간 이상은?')
    assert.equal(await hint.innerText(),'답변할 질문 6건. 30분 이상 1건.')
    await say('그럼 10.5분 이하는?')
    assert.equal(await hint.innerText(),'대기 시간은 1분 단위로 물어봐 주세요.')
    await say('그럼 전체 대기 시간은?')
    assert.equal(await hint.innerText(),'응답 대기 6건. 최장 대기 42분 · 답변할 질문.')
    Object.assign(brief,await read(false))
    await say('그럼 질문은 몇 분째야?')
    assert.equal(await hint.innerText(),'답변할 질문 6건. SMART가 꺼져 있어 대기 시간을 확인할 수 없어요.')
    await say('그럼 확인 못 한 건?')
    assert.equal(await hint.innerText(),'답변할 질문 6건. 대기 시간 미확인 6건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    assert.equal(calls.filter(c=>c==='brief').length,start+55)
    const kinds=[{responseKind:'approval'},{needsInput:true},{responseKind:'selection'},
     {startupBlock:'other'},{startupBlock:'login'},{queuedChatState:'uncertain'},{stallReason:{code:'check',label:'private'}}]
    const queue=Array.from({length:224},(_,i)=>({
     exited:null,id:i+1,...kinds[i%7],attentionSince:now-(i+1)*60000}))
    const large=require('../hud-brief')({terms:queue,attention:[],activeApiChats:[]},now)
    assert.equal(large.waitBuckets,undefined)
    assert.ok(Buffer.byteLength(JSON.stringify(large))<8192)
    delete brief.waitBuckets
    Object.assign(brief,large)
    await say('허브 대기 시간이 30분 이상인 건 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 30분 이상 195건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await say('그럼 시간 미확인은 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 대기 시간 미확인 0건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await say('허브 승인 대기랑 입력 대기는 각각 몇 건이야?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 입력 대기 32건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await say('그럼 각각 30분 이하는?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 30분 이하 5건. 입력 대기 32건. 30분 이하 5건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await say('그중 30분 미만은?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 30분 미만 5건. 입력 대기 32건. 30분 미만 4건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    assert.equal(calls.filter(c=>c==='brief').length,start+60)
    await say('그럼 이십 분 이상은?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 20분 이상 29건. 입력 대기 32건. 20분 이상 29건.')
    await say('허브 대기 시간이 십 분 이상인 건 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 10분 이상 215건.')
    await say('그럼 한 시간 오 분 미만은?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 65분 미만 64건.')
    await say('그럼 반 시간 넘은 건 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 30분 초과 194건.')
    assert.equal(calls.filter(c=>c==='brief').length,start+64)
    failNext()
    await say('그중에 승인과 선택은 각각 몇 건이야?')
    assert.match(await hint.innerText(),/불러오지 못했어요.*다시 불러 줘/)
    assert.equal(calls.filter(c=>c==='brief').length,start+65)
    await say('다시 불러 줘')
    assert.equal(await hint.innerText(),'승인 대기 32건. 30분 초과 27건. 선택 대기 32건. 30분 초과 28건.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    await say('그중 승인 요청은 몇 개야?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 30분 초과 27건.')
    await say('허브 대기 시간 미확인은 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 대기 시간 미확인 0건.')
    await say('그중 입력 대기는?')
    assert.equal(await hint.innerText(),'입력 대기 32건. 대기 시간 미확인 0건.')
    assert.equal(calls.filter(c=>c==='brief').length,start+69)
    await say('허브 삼십 분 미만 대기 중인 작업은 몇 건이야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 30분 미만 29건.')
    await say('그중에서 제일 오래된 건?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 30분 미만 29건. 최장 대기 29분.')
    await say('그중 승인과 입력은 각각 몇 분째야?')
    assert.equal(await hint.innerText(),'승인 대기 32건. 30분 미만 5건. 최장 대기 29분. 입력 대기 32건. 30분 미만 4건. 최장 대기 23분.')
    assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    assert.equal(calls.filter(c=>c==='brief').length,start+72)
    await say('허브 대기 시간이 스무 분 미만인 건 몇 개야?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 20분 미만 19건.')
    await say('그럼 백이십 분을 넘은 건?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 120분 초과 104건.')
    await say('그럼 하루 이상은?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 1440분 이상 0건.')
    await say('그럼 90초 미만은?')
    assert.equal(await hint.innerText(),'대기 시간은 1분 단위로 물어봐 주세요.')
    await say('그럼 120초를 넘지 않은 건?')
    assert.equal(await hint.innerText(),'응답 대기 224건. 2분 이하 2건.')
    assert.equal(calls.filter(c=>c==='brief').length,start+77)
    const mixed=[57,8,5,null].map((m,i)=>({id:i+1,exited:null,responseKind:'approval',attentionSince:m===null?undefined:now-m*60000}))
    delete brief.waitTriples
    Object.assign(brief,require('../hud-brief')({terms:mixed,attention:[],activeApiChats:[]},now))
    for(const [question,expected] of [
      ['허브 승인 대기 시간이 십 분 미만인 건 몇 건이야?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 대기 시간 미확인 1건.'],
      ['그럼 최소 몇 건이야?','승인 대기 4건. 10분 미만 최소 2건. 대기 시간 미확인 1건.'],
      ['그럼 최대 몇 건까지 가능해?','승인 대기 4건. 10분 미만 최대 3건. 대기 시간 미확인 1건.'],
      ['그중 대기 시간이 확인된 작업은 몇 건이야?','승인 대기 4건. 대기 시간 확인 3건. 10분 미만 최소 2건, 최대 3건. 대기 시간 미확인 1건.'],
      ['그럼 제일 오래 기다린 건 몇 분째야?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 최장 대기 8분. 대기 시간 미확인 1건.'],
      ['허브 승인 대기 시간이 확인된 작업은 몇 건이야?','승인 대기 4건. 대기 시간 확인 3건.'],
      ['그럼 전체 대기 시간은?','응답 대기 4건. 확인된 최장 대기 57분 · 승인 필요. 대기 시간 미확인 1건.']
    ]){
      await say(question)
      assert.equal(await hint.innerText(),expected)
      assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+84)
    for(const [question,expected] of [
      ['허브 평균 대기 시간은?','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 미확인 1건.'],
      ['허브 승인 대기 시간 중앙값은?','승인 대기 4건. 확인된 3건 기준 대기 시간 중앙값 8분. 대기 시간 미확인 1건.'],
      ['그럼 최단 대기는?','승인 대기 4건. 확인된 3건 기준 최단 대기 5분. 대기 시간 미확인 1건.'],
      ['그럼 10분 미만인 작업의 평균 대기 시간은?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 2건 기준 평균 대기 6분 30초. 대기 시간 미확인 1건.'],
      ['그럼 중앙값은?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 2건 기준 대기 시간 중앙값 6분 30초. 대기 시간 미확인 1건.'],
      ['그럼 최소 몇 분이야?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 2건 기준 최단 대기 5분. 대기 시간 미확인 1건.'],
      ['그럼 선택은요?','선택 대기 0건.'],
      ['그럼 전체는?','응답 대기 4건. 확인된 3건 기준 최단 대기 5분. 대기 시간 미확인 1건.'],
      ['그럼 승인과 선택은 각각 평균 몇 분이야?','승인 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 미확인 1건. 선택 대기 0건.'],
      ['그중 미확인은?','승인 대기 4건. 대기 시간 미확인 1건. 선택 대기 0건. 대기 시간 미확인 0건.']
    ]){
      await say(question)
      assert.equal(await hint.innerText(),expected)
      assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+94)
    for(const [question,expected] of [
      ['허브 평균 대기 시간과 중앙값 알려줘','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 중앙값 8분. 대기 시간 미확인 1건.'],
      ['허브 승인 대기 시간 통계를 보여 줘','승인 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 중앙값 8분. 최단 대기 5분. 대기 시간 미확인 1건.'],
      ['그럼 10분 미만인 작업의 평균과 중앙값은?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 2건 기준 평균 대기 6분 30초. 대기 시간 중앙값 6분 30초. 대기 시간 미확인 1건.'],
      ['그럼 선택은요?','선택 대기 0건.'],
      ['그럼 전체는?','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 중앙값 8분. 대기 시간 미확인 1건.'],
      ['허브 대기 시간 중앙값과 평균 알려줘','응답 대기 4건. 확인된 3건 기준 대기 시간 중앙값 8분. 평균 대기 23분 20초. 대기 시간 미확인 1건.'],
      ['허브 승인과 선택은 각각 평균과 최단은?','승인 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 최단 대기 5분. 대기 시간 미확인 1건. 선택 대기 0건.']
    ]){
      await say(question)
      assert.equal(await hint.innerText(),expected)
      assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+101)
    for(const [question,expected] of [
      ['허브 대기 시간 평균이랑 중앙값이 어떻게 되나요?','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 중앙값 8분. 대기 시간 미확인 1건.'],
      ['허브 대기 시간 평균이랑 최장 대기 시간은?','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 최장 대기 57분. 대기 시간 미확인 1건.'],
      ['허브 대기 시간 최장과 최단은?','응답 대기 4건. 확인된 3건 기준 최장 대기 57분. 최단 대기 5분. 대기 시간 미확인 1건.'],
      ['허브 대기 시간 평균과 중앙값, 최단과 최장도 부탁해','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 대기 시간 중앙값 8분. 최단 대기 5분. 최장 대기 57분. 대기 시간 미확인 1건.'],
      ['허브 승인 대기 시간 최장과 평균은 몇 분인가요?','승인 대기 4건. 확인된 3건 기준 최장 대기 57분. 평균 대기 23분 20초. 대기 시간 미확인 1건.'],
      ['그중 10분 미만인 작업의 평균과 최장은?','승인 대기 4건. 10분 미만 최소 2건, 최대 3건. 확인된 2건 기준 평균 대기 6분 30초. 최장 대기 8분. 대기 시간 미확인 1건.'],
      ['그럼 선택은요?','선택 대기 0건.'],
      ['그럼 전체는?','응답 대기 4건. 확인된 3건 기준 평균 대기 23분 20초. 최장 대기 57분. 대기 시간 미확인 1건.'],
      ['허브 최장 대기 시간은 몇 분이야?','응답 대기 4건. 확인된 최장 대기 57분 · 승인 필요. 대기 시간 미확인 1건.'],
      ['그럼 최단과 최장은?','응답 대기 4건. 확인된 3건 기준 최단 대기 5분. 최장 대기 57분. 대기 시간 미확인 1건.']
    ]){
      await say(question)
      assert.equal(await hint.innerText(),expected)
      assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+111)
    await say('허브 대기 시간 평균과 표준편차도 알려줘')
    assert.equal(await hint.innerText(),'평균·중앙값·최단·최장 대기 시간을 물어봐 주세요. 질문은 보내지 않았어요.')
    assert.equal(calls.filter(c=>c==='brief').length,start+111)
    await say('허브 전송 확인 대기 시간 평균과 표준편차 알려줘')
    assert.equal(await hint.innerText(),'평균·중앙값·최단·최장 대기 시간을 물어봐 주세요. 질문은 보내지 않았어요.')
    assert.equal(calls.filter(c=>c==='brief').length,start+111)
    await say('허브 오늘 대기 시간 평균과 최장 알려줘')
    assert.match(await hint.innerText(),/현재 작업만 확인할 수 있어요\. 오늘 실행 성공 3건/)
    assert.doesNotMatch(await hint.innerText(),/평균 대기|최장 대기/)
    await say('허브 오늘과 어제의 평균 대기 시간 비교해 줘')
    assert.match(await hint.innerText(),/현재 작업만 확인할 수 있어요\. 어제 .*오늘 실행 성공 3건/)
    assert.equal(calls.filter(c=>c==='brief').length,start+113)
    for(const n of [640,1100]){
     const terms=Array.from({length:n},(_,i)=>({
      exited:null,id:i+1,...kinds[n===640?0:i%7],attentionSince:now-(i+1)*60000}))
     delete brief.waitStats
     delete brief.waitBuckets
     delete brief.waitTriples
     Object.assign(brief,require('../hud-brief')({terms,attention:[],activeApiChats:[]},now))
     if(n===640){
      await say('허브 대기 시간 평균과 최장 알려줘')
      assert.equal(await hint.innerText(),'응답 대기 640건. 평균 대기 320분 30초. 최장 대기 640분.')
      await say('그럼 표준편차만')
      assert.match(await hint.innerText(),/질문은 보내지 않았어요/)
      assert.equal(calls.filter(c=>c==='brief').length,start+114)
      await say('그럼 평균만')
      assert.equal(await hint.innerText(),'응답 대기 640건. 평균 대기 320분 30초.')
     }else{
      await say('그럼 중앙값과 최장은?')
      assert.equal(await hint.innerText(),'응답 대기 1100건. 대기 시간 중앙값 550분 30초. 최장 대기 1100분.')
      await say('그럼 60분 이상인 작업의 평균과 최장은?')
      assert.match(await hint.innerText(),/최장 대기 1100분\. 평균 대기 · 시간 정보 부족으로 계산 불가\. 조건 확인 불가 \d+건\.$/)
     }
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    await say('허브 오늘 최대 대기 시간은?')
    assert.match(await hint.innerText(),/현재 작업만 확인할 수 있어요\. 오늘 실행 성공 3건/)
    assert.doesNotMatch(await hint.innerText(),/최장 대기|1100분/)
    assert.equal(calls.filter(c=>c==='brief').length,start+118)
    const paired=[12,20,4,2,18,6].map((m,i)=>({
     exited:null,id:i+1,responseKind:i%2?'selection':'approval',attentionSince:now-m*60000}))
    delete brief.waitTriples
    Object.assign(brief,require('../hud-brief')({terms:paired,attention:[],activeApiChats:[]},now))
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
     await say(question)
     assert.equal(await hint.innerText(),expected)
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(temporary,1)
    assert.equal(calls.filter(c=>c==='brief').length,start+122)
    for(const [question,expected] of [
     ['허브 승인과 선택 대기 중 어느 쪽이 더 많아?','건수가 같아요. 승인 대기 3건. 선택 대기 3건.'],
     ['두 개 합치면 몇 건이야?','두 유형 합계 6건. 승인 대기 3건. 선택 대기 3건.'],
     ['그럼 둘 다 10분 이상인 건?','승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.'],
     ['그럼 둘 다 합계는?','두 유형 합계 3건. 승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.'],
     ['둘 중에 더 오래 기다린 건?','최장 대기가 더 긴 쪽 · 선택 대기. 승인 대기 3건. 10분 이상 2건. 최장 대기 18분. 선택 대기 3건. 10분 이상 1건. 최장 대기 20분.'],
     ['그럼 어느 쪽이 더 많아요?','건수가 더 많은 쪽 · 승인 대기. 승인 대기 3건. 10분 이상 2건. 선택 대기 3건. 10분 이상 1건.']
    ]){
     await say(question)
     assert.equal(await hint.innerText(),expected)
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    await say('둘 다 어제는?')
    assert.match(await hint.innerText(),/현재 작업만 확인할 수 있어요\. 어제 일부 기록 기준 실행 성공 6건/)
    await say('그럼 둘 다 오늘은?')
    assert.match(await hint.innerText(),/현재 작업만 확인할 수 있어요\. 오늘 실행 성공 3건/)
    assert.doesNotMatch(await hint.innerText(),/어제|최장 대기|두 유형 합계|더 많은 쪽/)
    assert.equal(calls.filter(c=>c==='brief').length,start+130)
    const secondsPair=[731,779,630].map((s,i)=>({
     exited:null,id:i+1,responseKind:i%2?'selection':'approval',attentionSince:now-s*1000}))
    Object.assign(brief,require('../hud-brief')({terms:secondsPair,attention:[],activeApiChats:[]},now))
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
     await say(question)
     assert.equal(await hint.innerText(),expected)
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+138)
    for(const [question,expected] of [
     ['허브 승인과 선택 대기 시간 평균은?','승인 대기 2건. 평균 대기 11분 20초. 선택 대기 1건. 평균 대기 12분 59초.'],
     ['그럼 차이는?','평균 대기 · 차이 1분 39초. 승인 대기 2건. 평균 대기 11분 20초. 선택 대기 1건. 평균 대기 12분 59초.'],
     ['그럼 최단은 몇 초 차이나?','최단 대기 · 차이 149초. 승인 대기 2건. 최단 대기 10분 30초. 선택 대기 1건. 최단 대기 12분 59초.']
    ]){
     await say(question)
     assert.equal(await hint.innerText(),expected)
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+141)
    for(const [question,expected] of [
     ['허브 승인과 선택 대기 10분 이상인 건 몇 건 차이야?','건수 차이 1건. 승인 대기 2건. 10분 이상 2건. 선택 대기 1건. 10분 이상 1건.'],
     ['그럼 12분 이상인 건 몇 건 차이야?','건수 차이 0건. 승인 대기 2건. 12분 이상 1건. 선택 대기 1건. 12분 이상 1건.'],
     ['그럼 10분 이상인 건 몇 초 차이야?','최장 대기 차이 48초. 승인 대기 2건. 10분 이상 2건. 최장 대기 12분 11초. 선택 대기 1건. 10분 이상 1건. 최장 대기 12분 59초.'],
     ['그럼 10분 이상인 작업의 평균 차이는?','평균 대기 · 차이 1분 39초. 승인 대기 2건. 10분 이상 2건. 평균 대기 11분 20초. 선택 대기 1건. 10분 이상 1건. 평균 대기 12분 59초.'],
     ['그럼 10분 이상인 작업 중에 선택과 승인 몇 건 차이야?','건수 차이 1건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.'],
     ['그럼 10분 이상인 거 합치면 몇 건이야?','두 유형 합계 3건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.'],
     ['그럼 두 유형 차이 다시 알려줘','건수 차이 1건. 선택 대기 1건. 10분 이상 1건. 승인 대기 2건. 10분 이상 2건.']
    ]){
     await say(question)
     assert.equal(await hint.innerText(),expected)
     assert(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth))
    }
    assert.equal(calls.filter(c=>c==='brief').length,start+148)
   }finally{delete brief.waitTriples;Object.assign(brief,saved)}
   assert.equal(calls.filter(c=>c==='npu').length,1)
  }finally{
   Object.assign(brief,savedTotals)
   brief.counts.wait=1
   brief.items.wait=waitingRows
  }
 }
 if(width===412){
  const start=calls.filter(c=>c==='brief').length
  const draft=p.locator('#draft'),send=p.locator('#send')
  const q='그럼 지금 진행률은?'
  await p.locator('#hudType').tap()
  await draft.fill(q)
  let hold
  const pending=new Promise(resolve=>{hold=resolve})
  await p.route('**/hub-brief',hold,{times:1})
  await Promise.all([p.waitForRequest('**/hub-brief'),send.tap()])
  const stale=await pending
  assert.equal(stale.request().postData(),null)
  await p.evaluate(()=>{
   window.labNow=Date.now
   Date.now=()=>window.labNow()+720000
   document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('응답이 늦었어요'))
  assert.equal(await draft.inputValue(),q)
  assert(await p.locator('#hudReplay').isHidden())
  await p.evaluate(()=>{Date.now=window.labNow})
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('46%'))
  assert.equal(await draft.inputValue(),'')
  const old=structuredClone(brief)
  old.items.busy[0].percent=9
  await stale.fulfill({json:old})
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  assert.match(await p.locator('#hint').innerText(),/46%/)
  await p.locator('#hudType').tap()
  await draft.fill('그럼 어제 산출물은 몇 개야?')
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('산출물 3건'))
  await p.evaluate(()=>window.labVoice(new Int16Array(40000),false,{frames:50,strong:46,peak:0.3,neural:true,probe:{take:async()=> '그럼 지금은?'}}))
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('46%'))
  assert.equal(calls.filter(c=>c==='brief').length,start+3)
  await p.setViewportSize({width:320,height:320})
  const hint=p.locator('#hint')
  await p.locator('#hudType').tap()
  await draft.fill('허브 어제랑 오늘 진행률을 비교해 줘')
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('진행률은 현재 작업만'))
  assert(await hint.evaluate(n=>{n.scrollTop=n.scrollHeight;return n.scrollTop>0}))
  await p.locator('#hudType').tap()
  await draft.fill('오늘이랑 어제 비교해 줘')
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('어제 일부 기록 기준'))
  assert.match(await hint.innerText(),/오늘 실행 성공 3건/)
  assert.equal(await hint.evaluate(n=>n.scrollTop),0)
  assert.equal(calls.filter(c=>c==='brief').length,start+5)
  // Keep both days visible when a narrow screen has enough vertical room.
  await p.setViewportSize({width:320,height:510})
  assert(await hint.evaluate(n=>{
   const bounds=id=>document.getElementById(id).getBoundingClientRect()
   return n.scrollHeight<=n.clientHeight&&n.scrollWidth<=n.clientWidth&&
    bounds('hudStrip').bottom<=bounds('conversation').top&&bounds('conversation').bottom<=innerHeight&&
    bounds('stage').top>=bounds('castOpen').bottom
  }))
  assert.match(await hint.innerText(),/^어제 일부 기록 기준 실행 성공 6건.*오늘 실행 성공 3건/)
  assert.equal(calls.filter(c=>c==='brief').length,start+5)
  await p.setViewportSize({width,height:800})
  await p.locator('#hudType').tap()
  await draft.fill('허브 어제 업무 요약')
  failNext()
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('불러오지 못'))
  await draft.fill('다시 시도해 주세요')
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('어제 일부 기록 기준 실행 성공 6건'))
  assert.equal(await draft.inputValue(),'')
  assert.equal(calls.filter(c=>c==='brief').length,start+7)
  // A delayed transcript must not replace a newer typed lookup after reconnect.
  await p.evaluate(()=>{
   const probe={take:(_,signal)=>new Promise(resolve=>{
    window.releaseTranscript=()=>{resolve('허브 어제 업무 요약');return signal.aborted}
   })}
   window.transcript=window.labVoice(new Int16Array(40000),false,{frames:50,strong:46,peak:0.3,neural:true,probe})
   for(let i=0;i<3;i++){
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
   }
  })
  await p.locator('#hudType').tap()
  await draft.fill('허브 오늘 업무 요약')
  await send.tap()
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.startsWith('오늘 실행 성공 3건'))
  assert(await p.evaluate(async()=>{
   const aborted=window.releaseTranscript()
   await window.transcript
   return aborted
  }))
  assert.match(await hint.innerText(),/^오늘 실행 성공 3건/)
  assert.equal(calls.filter(c=>c==='brief').length,start+8)
  let disconnected=true
  await p.route('**/channel',route=>{
   const {op}=route.request().postDataJSON()
   if(disconnected&&['watch','home'].includes(op))return route.fulfill({status:503,json:{}})
   return route.fallback()
  })
  await p.waitForFunction(()=>document.querySelector('#micState').textContent.includes('대화 연결 확인 필요'))
  assert.equal(await p.locator('#micState').getAttribute('data-state'),'끊김')
  disconnected=false
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await p.waitForFunction(()=>document.querySelector('#conversation').classList.contains('connected'))
  assert.doesNotMatch(await p.locator('#micState').innerText(),/대화 연결 확인 필요/)
  assert.match(await hint.innerText(),/^오늘 실행 성공 3건/)
  assert.equal(calls.filter(c=>c==='brief').length,start+8)
 }
 const reads=calls.filter(c=>c==='brief').length
 await p.locator('#hudType').tap()
 await p.locator('#draft').fill('그럼 어제는 몇 건이었어?')
 await p.evaluate(()=>{
  window.hudPanel(false)
  window.hudPanel(true)
  const form=document.querySelector('#write')
  form.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();form.dataset.sent='yes'},true)
 })
 await p.locator('#hudType').tap()
 assert.equal(await p.locator('#draft').inputValue(),'그럼 어제는 몇 건이었어?')
 await p.locator('#send').tap()
 assert.equal(await p.locator('#write').getAttribute('data-sent'),null)
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('실행 성공 6건'))
 assert.equal(calls.filter(c=>c==='brief').length,reads+1)
 await p.locator('#hudType').tap()
 await p.locator('#draft').fill('허브 어제 진행률 알려 줘')
 await p.locator('#send').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('진행률은 현재 작업만'))
 assert.match(await p.locator('#hint').innerText(),/어제 일부 기록 기준 실행 성공 6건/)
 assert.doesNotMatch(await p.locator('#hint').innerText(),/%/)
 await p.evaluate(()=>{const now=Date.now();Date.now=()=>now+86400000})
 await p.locator('#hudReplay').tap()
 await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('날짜가 바뀌'))
 assert(await p.locator('#hudReplay').isHidden())
 assert.equal(calls.filter(c=>c==='brief').length,reads+2)
 assert.equal(await p.locator('#write').getAttribute('data-sent'),null)
 assert.equal(calls.filter(c=>c==='npu').length,1)
 if(width===412){
  const pending=[]
  await p.route('**/_hud_status',route=>{
   const id=route.request().headers()['x-hud-chat']
   if(!id)return route.fallback()
   pending.push(id)
   return route.fulfill({json:{chat:true,device:'휴대폰 NPU',model:'준비 완료'}})
  })
  const request=p.waitForRequest(r=>!!r.headers()['x-hud-chat'])
  await p.evaluate(()=>{window.labAnswer=window.hudNpuChat('나뭇잎의 색깔은?',new AbortController().signal)})
  const id=(await request).headers()['x-hud-chat']
  assert.match(await p.evaluate(key=>window.hudChatInput(key),id),/나뭇잎/)
  await p.locator('#micState').tap()
  await p.getByLabel('일반 대화도 허용',{exact:true}).uncheck()
  await p.locator('#hudFacts > div button').tap()
  assert.equal(await p.evaluate(key=>{
   window.hudChatReply(key,'늦게 도착한 답')
   return window.labAnswer
  },id),'failed')
  assert.equal(await p.evaluate(key=>window.hudChatInput(key),id),'')
  assert(await p.locator('#hudReplay').isHidden())
  assert.doesNotMatch(await p.locator('#hint').innerText(),/늦게 도착한 답/)
  assert.deepEqual(pending,[id])
  const beforeMic=calls.filter(c=>c==='brief').length
  // Exercise the packaged detector with synthetic 50 ms frames, not a microphone.
  const frames=(count,sound=false)=>p.evaluate(([count,sound])=>{
   for(let i=0;i<count;i++){
    const pcm=new Int16Array(800)
    if(sound)for(let j=0;j<pcm.length;j++)pcm[j]=(j%40<20?1:-1)*(i%2?8200:3200)
    window.hudFrame(btoa(String.fromCharCode(...new Uint8Array(pcm.buffer))))
   }
  },[count,sound])
  await frames(14)
  await frames(47,true)
  const early=p.waitForResponse('**/recognize')
  await frames(5)
  assert.equal((await early).status(),200)
  assert.match(await p.locator('#micState').innerText(),/말끝 확인 중/)
  await p.evaluate(()=>window.hudFrame('error'))
  await frames(20)
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  assert.equal(calls.filter(c=>c==='brief').length,beforeMic)
  await frames(47,true)
  await frames(20)
  await p.waitForFunction(()=>document.querySelector('#hint').textContent.includes('진행 중'))
  assert.equal(calls.filter(c=>c==='brief').length,beforeMic+1)
  assert.deepEqual(pending,[id])
 }
 assert(!calls.some(c=>!['home','watch','npu','brief'].includes(c)))
 assert.equal(errors.length,0,errors[0])
 await p.close()
 assert.equal(b.contexts().length,0)
 console.log('passed',width,calls.filter(c=>c==='brief').length)
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
