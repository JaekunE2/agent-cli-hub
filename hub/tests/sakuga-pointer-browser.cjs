const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
  const browser=await chromium.launch({args:['--disable-gpu']})
  try{
    const p=await browser.newPage({hasTouch:true})
    await p.addInitScript(()=>localStorage.setItem('ach-style','sakuga'))
    await p.goto(app.url)
    await p.waitForFunction(()=>window.hubSakuga?.enabled())
    await p.evaluate(()=>{
      SakugaFX.impactFlash=(x,y)=>window.hit=[x,y]
      const button=document.createElement('button')
      button.dataset.copy='test'
      button.style.cssText='position:fixed;left:50px;top:80px;width:400px;height:100px;z-index:2147483647'
      button.onclick=e=>e.stopPropagation()
      document.body.append(button)
      window.probe=button
      const f=document.createElement('iframe')
      f.style.cssText='position:fixed;left:60px;top:240px;width:500px;height:200px;border:4px solid;transform:scale(.8);transform-origin:0 0;z-index:2147483647'
      document.body.append(f)
      f.contentDocument.body.append(button.cloneNode())
      bindVisualControls(f.contentDocument)
    })
    async function check(x,y){
      const hit=await p.evaluate(()=>window.hit)
      assert(hit&&Math.hypot(hit[0]-x,hit[1]-y)<2,JSON.stringify({hit,x,y}))
    }
    await p.mouse.click(74,113)
    await check(74,113)
    await p.touchscreen.tap(422,156)
    await check(422,156)
    await p.mouse.click(122,330)
    await check(122,330)
    const center=await p.evaluate(()=>{
      probe.focus()
      const r=probe.getBoundingClientRect()
      return [r.left+r.width/2,r.top+r.height/2]
    })
    await p.keyboard.press('Enter')
    await check(...center)
    console.log('Sakuga pointer, touch, scaled frame and keyboard passed')
  }finally{await browser.close();app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
