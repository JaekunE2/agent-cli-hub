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
 await p.click('.settings-index [aria-controls=settings-sgNotifications]')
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
 await p.click('.settings-index [aria-controls=settings-sgDelegation]')
 if(!await p.locator('#delegationSettings').isVisible()) await p.click('#sgDelegation button')
 const selected=p.locator('#delModeSeg [aria-checked=true]')
 const widths=()=>p.locator('#delModeSeg button').evaluateAll(buttons=>buttons.map(b=>b.offsetWidth))
 const before=await widths()
 await p.click('[data-del-mode=auto]')
 assert.equal(await selected.getAttribute('data-del-mode'),'auto')
 assert.deepEqual(await widths(),before)
 await selected.evaluate(b=>Promise.all(b.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished)))
 assert.equal(await selected.evaluate(b=>{
   const css=getComputedStyle(b)
   return css.color==='rgb(255, 255, 255)' && css.backgroundColor==='rgb(0, 0, 0)' &&
     css.borderWidth==='0px' && b.closest('sakuga-segmented').shadowRoot.querySelector('slot')!==null
 }),true)
 await selected.press('ArrowLeft')
 assert.equal(await selected.getAttribute('data-del-mode'),'confirm')
 const checkbox=p.locator('sakuga-checkbox[hub]').first()
 await checkbox.locator('input').check()
 assert(await checkbox.locator('.box').isVisible())
 assert(await p.locator('sakuga-button[hub] #delSaveBtn').isEnabled())
 await p.evaluate(()=>applyVfx('off'))
 await checkbox.locator('.box').waitFor({state:'hidden'})
 assert.equal(await checkbox.locator('input').isChecked(),true)
 await p.evaluate(()=>applyVfx('vivid'))
 await p.click('.settings-index [aria-controls=settings-sgTheme]')
 const {live,standard}=require('./sakuga-preview-cases.cjs')
 for (const [names,count] of [[live,13],[standard,18]]) {
   const ready=await p.evaluate(list=>list.filter(name=>
     customElements.get('sakuga-'+(name==='secondary'?'button':name))),names)
   assert.equal(ready.length,count)
 }
 const gpuData={gpus:[{index:0,name:'Test',key:'local:0',host:'local',util:73,usedMB:5120,totalMB:12000}],servers:[],waiting:[],running:[]}
 await p.route('**/api/gpu*',route=>route.fulfill({json:gpuData}))
 await p.evaluate(gpu=>{state.gpu=gpu;select({kind:'home'});updateHomeWidget('homeStats',homeStatsHTML())},gpuData)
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
