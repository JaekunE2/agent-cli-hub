const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
const b=await chromium.launch({args:['--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1200,height:840}})
 const errors=[]
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.setDefaultTimeout(15000)
 await p.goto(f.url+'/#home')
 await p.waitForFunction(()=>booted)
 await p.evaluate(()=>{applyNavEffect('full');applyTheme('light');applyStyle('sakuga');hubMotion.setMotion('standard');hubVfx.setLevel('vivid')})
 await p.waitForFunction(()=>customElements.get('sakuga-dial')&&window.hubSakuga?.enabled())
 await p.route('**/api/chat-progress?*',route=>route.fulfill({json:{available:true,enabled:true,currentId:'r',recent:[{requestId:'r',percent:62,status:'running',message:'[Build] 검토'}]}}))
 await p.evaluate(()=>{
   state.terms.find(x=>x.id==='2').status='busy'
   state.homeSchedules=[{name:'테스트',state:'active'}]
   updateHomeWidget('homeStats',homeStatsHTML())
   updateHomeWidget('homeLists',homeListsHTML())
 })
 assert.equal(await p.locator('#homeLists [data-open-term], #homeStats [data-hnav=terms]').count(),0)
 // Freeze the first frame to catch transient overflow.
 await p.addStyleTag({content:'#homeLists .m-row:hover::after{animation-play-state:paused!important}'})
 const cards=['#homeStats .h-stat','#homeLists [data-hrecent]','#homeLists .home-schedule','#homeLists [data-home-plugin]','#side .snav-item','#side .snav-subitem']
 for(const selector of cards){
   const el=p.locator(selector).first()
   await el.hover()
   if(selector.startsWith('#homeLists')) {
     const extra=await el.evaluate(e=>e.parentElement.scrollWidth-e.parentElement.clientWidth)
     assert.equal(extra,0,selector+' hover overflow')
   }
   assert.equal(await el.evaluate(e=>getComputedStyle(e,'::after').backgroundColor),'rgb(0, 0, 0)',selector)
 }
 await p.click('#homeLists [data-hnav=terms-recent]')
 await p.click('[data-terms-tab=active]')
 await p.evaluate(()=>{
   state.terms.find(x=>x.id==='2').status='busy'
   paintTermsBody()
 })
 const term=p.locator('#termsBody [data-open-term="2"]')
 await term.locator('.m-row-t').hover()
 await p.waitForFunction(()=>document.querySelector('#termsBody [data-open-term="2"]').style.getPropertyValue('--task-done')==='62%')
 assert.match(await term.evaluate(el=>getComputedStyle(el,'::after').animationName),/hub-card-flow/)
 const paint=await term.evaluate(el=>{const c=getComputedStyle(el,'::after');return [c.backgroundImage,c.backgroundSize]})
 assert.match(paint[0],/linear-gradient\(103deg/)
 assert.match(paint[1],/^62% /)
 await p.mouse.move(0,0)
 await p.waitForFunction(()=>!document.querySelector('#termsBody [data-open-term="2"]').style.getPropertyValue('--task-done'))
 const row=p.locator('#termsBody .m-row').first()
 await row.hover()
 assert.equal(await row.evaluate(el=>getComputedStyle(el,'::after').backgroundColor),'rgb(0, 0, 0)')
 await p.evaluate(()=>applyNavEffect('plain'))
 await p.waitForTimeout(350)
 assert.notEqual(await row.evaluate(el=>getComputedStyle(el,'::after').backgroundColor),'rgb(0, 0, 0)')
 console.log('PASS home, linked lists, progress and plain mode')
 assert.deepEqual(errors,[])
}finally{await b.close();await f.close()}})()
