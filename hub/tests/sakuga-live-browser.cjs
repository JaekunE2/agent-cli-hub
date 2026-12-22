const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
const b=await chromium.launch({args:['--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1200,height:840}})
 const errors=[]
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.setDefaultTimeout(15000)
 await p.route('**/api/delegation/config',route=>route.fulfill({json:{config:{maxCallsPerSession:3}}}))
 await p.goto(f.url+'/?open=appearance')
 await p.waitForFunction(()=>booted)
 await p.evaluate(()=>{applyTheme('light');applyStyle('sakuga');hubMotion.setMotion('standard');hubVfx.setLevel('vivid')})
 await p.waitForFunction(()=>customElements.get('sakuga-dial')&&window.hubSakuga?.enabled())
 const combo=p.locator('#skAlertCue')
 await p.click('.settings-index [aria-controls=settings-sgTopRightApp]')
 assert.equal(await p.locator('#hubAlertCue').isVisible(),false)
 await combo.locator('.trig').click()
 await p.keyboard.press('ArrowDown')
 await p.keyboard.press('Enter')
 assert.equal(await p.locator('#hubAlertCue').inputValue(),'important')
 await combo.locator('.trig').click()
 await p.keyboard.press('Escape')
 assert.equal(await combo.locator('.trig').getAttribute('aria-expanded'),'false')
 const result=await p.evaluate(()=>{
   const input=document.getElementById('delMaxSess')
   if(input.disabled) throw Error("policy unavailable")
   input.closest('sakuga-stepper').shadowRoot.querySelector('.inc').click()
   return input.value
 })
 assert.equal(result,'4')
 await p.click('.settings-index [aria-controls=settings-sgTheme]')
 for (const [text,count] of [['실제 컴포넌트',9],['허브 기본 UI',22]]) {
   await p.evaluate(text=>{const el=document.querySelector('#skSearch');el.value=text;el.dispatchEvent(new Event('input'))},text)
   await p.waitForFunction(n=>document.querySelector('.sk-samples select').length===n,count)
 }
 await p.evaluate(()=>{state.gpu={gpus:[{index:0,name:'Test',key:'local:0',host:'local',util:73,usedMB:5120,totalMB:12000}],servers:[],waiting:[],running:[]};select({kind:'home'});updateHomeWidget('homeStats',homeStatsHTML())})
 const gpu=p.locator('#homeStats [data-hnav=gpu]')
 await gpu.hover()
 await p.waitForFunction(()=>{
   const card=document.querySelector('#homeStats [data-hnav=gpu]')
   return getComputedStyle(card,'::after').backgroundColor==='rgb(0, 0, 0)' &&
     getComputedStyle(card.querySelector('.h-stat-title')).color==='rgb(255, 255, 255)'
 })
 assert.equal(await gpu.locator('sakuga-dial').getAttribute('value'),'73')
 await p.evaluate(()=>applyVfx('off'))
 await gpu.locator('sakuga-dial').waitFor({state:'hidden'})
 console.log('PASS live components and home hover')
 assert.deepEqual(errors,[])
}finally{await b.close();await f.close()}})()
