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
    await p.waitForFunction(()=>typeof booted!=='undefined' && booted)
    await p.locator('#side .snav-item').first().hover()
    const menu = p.locator('#side .snav-item').nth(2)
    await menu.hover()
    await menu.focus()
    assert.equal(await p.locator('.sk-glide').count(),0)
    await p.evaluate(()=>openCommandPalette())
    assert.ok(await p.locator('.cmdk-item').count()>1)
    await p.keyboard.press('ArrowDown')
    assert.equal(await p.locator('.sk-glide').count(),1)
    await p.keyboard.press('Escape')
    await p.emulateMedia({reducedMotion:'reduce'})
    await p.locator('.sk-glide').waitFor({state:'detached',timeout:1500})
    await p.locator('#side .snav-item').first().hover()
    assert.equal(await p.locator('.sk-glide').count(),0)
    await p.emulateMedia({reducedMotion:'no-preference'})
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
    await p.evaluate(()=>{
      window.blasts=[]
      const burst=SakugaFX.inkBurst
      SakugaFX.inkBurst=(x,y,o)=>{blasts.push([x,y]);return burst(x,y,o)}
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}}})
      probe.onclick=()=>copyText('test',probe)
    })
    await p.mouse.click(78,112)
    assert.deepEqual(await p.evaluate(()=>blasts),[[78,112]])
    const result=await p.evaluate(async()=>{
      const host=document.createElement('div')
      host.innerHTML='<div class="msg" data-mi="0"><button data-quote-mi hidden></button><span>Selectable message</span></div>'
      document.body.append(host)
      HUB_UX.bindMessageSwipe(host)
      const msg=host.firstChild
      let quotes=0
      msg.firstChild.onclick=()=>{ quotes++ }
      function swipe(dx,end){
        for(const type of ['touchstart','touchmove',end]){
          const touch={clientX:180+(type==='touchstart'?0:dx),clientY:107}
          msg.dispatchEvent(Object.assign(new Event(type,{bubbles:true}),{touches:[touch],changedTouches:[touch]}))
        }
      }
      getSelection().selectAllChildren(msg.lastChild)
      swipe(-68,'touchend')
      if(quotes||msg.style.transform) throw Error('Selection triggered swipe')
      getSelection().removeAllRanges()
      swipe(-50,'touchend')
      swipe(-60,'touchcancel')
      swipe(-68,'touchend')
      await Promise.resolve()
      navigator.clipboard.writeText=async()=>{throw Error('blocked')}
      document.execCommand=()=>false
      await copyText('test',probe)
      return {quotes,blasts}
    })
    assert.deepEqual(result,{quotes:1,blasts:[[78,112]]})
    const motion=await p.evaluate(async()=>{
      const shell=document.createElement('div')
      shell.className='chat-shell'
      shell.style.cssText='position:fixed;top:100px;left:20px;width:300px;height:180px'
      shell.innerHTML='<div class="chat-scroll" style="overflow:auto"><p>Reply</p><div style="height:900px"></div></div>'
      document.body.append(shell)
      const feed=shell.firstChild
      const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const ink=()=>!!shell.querySelector('.sk-ink-scroll')
      let strokes=0
      SakugaFX.slash=()=>strokes++
      hubSakuga.reply(feed.firstChild,true)
      await frames()
      feed.scrollTop=90
      await frames()
      const auto=ink()
      feed.dispatchEvent(new WheelEvent('wheel',{deltaY:120}))
      feed.scrollTop+=120
      await frames()
      const user=ink()
      shell.remove()
      return {strokes,auto,user}
    })
    assert.deepEqual(motion,{strokes:1,auto:false,user:true})
    console.log('Sakuga pointer, touch, scaled frame and keyboard passed')
  }finally{await browser.close();app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
