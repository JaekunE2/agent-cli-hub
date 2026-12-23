const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fixture=require('./browser-fixture')
;(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()},()=>false)
  const browser=await chromium.launch({args:['--disable-gpu']})
  try{
    for(const [width,theme] of [[320,'light'],[390,'black'],[1200,'dark']]){
      const p=await browser.newPage({viewport:{width,height:720}})
      p.setDefaultTimeout(4000)
      await p.addInitScript(theme=>{
        localStorage.setItem('ach-theme',theme)
        localStorage.setItem('ach-style','sakuga')
      },theme)
      await p.goto(app.url)
      await p.evaluate(()=>select({kind:'term',id:'1'},'chat'))
      const input=p.locator('[data-chat-prompt]:visible').first()
      await input.waitFor()
      await p.waitForFunction(()=>window.hubSakuga?.enabled())
      await p.evaluate(()=>{
        paintSessionTokens({short:'110K',total:110000,input:20000,output:10000,cacheRead:80000,cacheHitPct:80})
        window.dots=[]
        const typing=hubSakuga.typing
        hubSakuga.typing=(el,type,pos)=>{
          dots.push({...pos})
          return typing(el,type,pos)
        }
      })
      const token=p.locator('#bar [data-session-tokens]')
      const mobile=width<=760
      if(mobile){
        assert.equal(await token.isVisible(),false)
        await p.click('[data-chat-tools]')
        await p.getByText('AI 협업',{exact:true}).click()
        await p.locator('.more-menu').getByText('자동 1명',{exact:true}).click()
      }else assert.match(await token.innerText(),/110K.*토큰/s)
      for(const el of [mobile?p.locator('#btnTermMore'):token,p.locator('[data-cooperate]:visible').first()]){
        const b=await el.boundingBox()
        assert(b.width>40 && b.x>=0 && b.x+b.width<=width,JSON.stringify(b))
      }
      const box=await input.boundingBox()
      await input.focus()
      await p.keyboard.insertText('가')
      await p.waitForFunction(()=>dots.length===1)
      await p.waitForTimeout(155)
      await p.keyboard.insertText('나다라')
      await p.waitForFunction(()=>dots.length===2)
      const [a,b]=await p.evaluate(()=>dots)

      assert(a.x>box.x && a.x<box.x+50 && b.x>a.x+20)
      await p.waitForTimeout(155)
      await input.evaluate(el=>{
        el.value='테스트 문장 '.repeat(45)+'\n가나다'
        el.setSelectionRange(el.value.length-2,el.value.length-2)
        el.scrollTop=el.scrollHeight
        el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))
      })
      await p.waitForFunction(()=>dots.length===3)
      const c=await p.evaluate(()=>dots[2]), r=await input.boundingBox()
      assert(Math.abs(c.x-a.x)<4 && c.y>=r.y && c.y<r.y+r.height)
      if(width===390){
        const effects=await input.evaluate(async el=>{
          const seen=[]
          for(const name of ['smokePlume','kira','ring','puff','donut','windRibbon']){
            const original=SakugaFX[name]
            SakugaFX[name]=(...args)=>{seen.push(name);return original(...args)}
          }
          const fire=async inputType=>{
            await new Promise(r=>setTimeout(r,150))
            el.dispatchEvent(new InputEvent('input',{inputType,bubbles:true}))
            await new Promise(requestAnimationFrame)
            await new Promise(requestAnimationFrame)
          }
          await fire('insertLineBreak')
          await fire('deleteContentBackward')
          await fire('insertFromPaste')
          hubVfx.setLevel('subtle')
          await fire('insertText')
          hubVfx.setLevel('vivid')
          return seen
        })
        assert.deepEqual(effects,['smokePlume','kira','ring'])
      }
      if(mobile){
        await input.blur()
        await p.click('#btnTermMore')
        await p.getByText('누적 토큰 · 110K',{exact:true}).click()
      }else await token.click()
      await p.getByText('110,000',{exact:true}).first().waitFor()
      await p.close()
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
