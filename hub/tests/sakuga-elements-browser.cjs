const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
 const p=await b.newPage({viewport:{width:1140,height:800}})
 const errors=[]
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(app.url+'/?open=appearance')
 await p.selectOption('#hubStyle','sakuga')
 await p.waitForFunction(()=>window.hubSakuga?.enabled())
 const cases=[
  ["#btnSideNew,#mBtnNew","don","groundSlamSmoke"],
  ["[data-chat-retry],[data-att-retry],[data-review-retry]","doon","ignitionFlare"],
  ["[data-live-stop],[data-structured-stop],[data-chat-pipeline-cancel]","zuza","brakeDust"],
  ["[data-fork-mi],[data-ed-fork]","bashi","animeBolt"],
  ["[data-copy-mi],[data-copy],[data-direct-copy],[data-copy-code]","kachi","impactFlash"],
  ["[data-quote-mi],[data-direct-quote]","shupa","smearTrail"],
  ["[data-edit-mi]","supa","dryBrushFangs"],
  ["[data-turn-open-diff]","zubaan","zSlash"],
  ["[data-load-older]","patapata","scrollUnfurl"],
  ["[data-chat-quote-clear],[data-remove-command]","kyu","suctionLines"],
  [".att-chip-rm,[data-att-rm]","fuwa","puff"],
  ["[data-apath],[data-work-file],[data-tool-jump-path]","kasha","slashWrap"],
  ["[data-art-refresh],[data-av-refresh],[data-memory-refresh]","hyururu","capeVortex"],
  ["[data-chat-mic]","pon","donut"],
  [".scroll-bottom-btn,[data-new-output]","byun","zipTail"],
  ["[data-pin-jump],[data-open-parent-sid]","hyun","itanoContrail"],
  ["[data-drw-close],[data-br-close]","shun","dialogZipDismiss"],
  ["[data-fav]","kiraan","starNova"],
  ["[data-cal=\"prev\"],[data-cal=\"next\"]","shu","windSpear"],
  ["[data-cal=\"today\"]","ka","impactRays"],
  ["[data-cal=\"addev\"]","bon","inkBurst"],
  ["[data-cal=\"addtask\"]","basa","inkBurst"],
  ["[data-cit],[data-cday],[data-cal-day]","kacha","pebble"],
  ["#btnSideCollapse","shururu","scrollRollShut"],
  ["#btnSideReopen,#btnMenu","buon","windRibbon"],
  ["#btnEventInbox","basha","splashCrown"],
  ["[data-hopen-new],[data-side-new-project]","don","groundSlamSmoke"],
  [".srow-open","shubaba","afterimageDash"],
  [".smart-chip,.slash-option","katakata","lines"],
  [".h-stat","pachin","wob"],
  ["[data-live-toggle]","dododo","smokePlume"],
  ["[data-ed-rewind]","zuza","windRibbon"],
  ["[data-cal=\"more\"],#btnSideMore","basha","splash"]
 ]
 const results=await p.evaluate(rules=>{
 const f=window.SakugaFX, calls=[], fail=[]
 for(const name of Object.keys(f)){
 if(typeof f[name]!=='function'||['paint','at','add','applyTune','Spring','advance','registerWords','Base','define','esc'].includes(name))continue
 const orig=f[name]
 f[name]=(...args)=>{calls.push(name);return orig(...args)}
 }
 const frame=document.createElement('iframe')
 frame.style.cssText='position:fixed;top:100px;width:360px;height:400px'
 document.body.append(frame)
 const doc=frame.contentDocument
 bindVisualControls(doc)
 for(const [selectors,word,effect] of rules){
 for(const sel of selectors.split(',')){
 const btn=doc.createElement(sel==='[data-apath]'?'a':sel==='.slash-option'?'div':'button')
 if(btn.tagName==='A') {btn.href='#';btn.onclick=e=>e.preventDefault()}
 btn.textContent='테스트'
 if(sel[0]==='#')btn.id=sel.slice(1)
 else if(sel[0]==='.')btn.className=sel.slice(1)
 else{const [key,v]=sel.slice(1,-1).split('=');btn.setAttribute(key,v?.replaceAll('"','')||'')}
 if(btn.matches('[data-hopen-new],[data-side-new-project]'))btn.innerHTML=UI_ICO.plus
 doc.body.append(btn)
 calls.length=0
 btn.click()
 const actual=document.querySelector('.vfx-kana')?.dataset.word
 if(actual!==word||!calls.includes(effect))fail.push([sel,actual,word,effect,calls.slice()])
 btn.remove()
 }
 }
 const field=document.querySelector('#delMaxDay')
 if(field){
   calls.length=0
   field.dispatchEvent(new FocusEvent('focusin',{bubbles:true}))
   field.value=field.value==='2'?'3':'2'
   field.dispatchEvent(new Event('change',{bubbles:true}))
   if(!calls.includes('afterimageRoll'))fail.push(['number roll',calls.slice()])
 }
 const target=doc.createElement('button')
 target.id='btnSideNew'
 doc.body.append(target)
 for(const mode of ['subtle','off','vivid']){
 hubVfx.setLevel(mode)
 if(mode==='vivid')hubMotion.setMotion('soft')
 calls.length=0
 target.click()
 if(calls.join()!==(mode==='subtle'?'ticks':'')) fail.push([mode,calls.slice()])
 }
 hubMotion.setMotion('standard')
 frame.remove()
 return fail
 },cases)
 await p.waitForTimeout(1200)
 console.log('cases',cases.reduce((n,r)=>n+r[0].split(',').length,0),'failures',JSON.stringify(results),'errors',errors)
 assert.deepEqual(errors,[]);assert.deepEqual(results,[])
 }finally{await b.close();app.close()}
})().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
