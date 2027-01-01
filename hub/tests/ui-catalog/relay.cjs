const path=require('node:path')
const root=path.resolve(__dirname,'../../../apps/ai-relay')
module.exports=async (p,shot)=>{
  await p.route(p.base+'/app-ai-relay/mock/**',r=>{
    const u=new URL(r.request().url())
    const name=u.pathname.split('/').at(-1)
    if(name==='api'){
      const action=r.request().postDataJSON().action
      return r.fulfill({json:action==='integrated'?{}:{config:{mode:'vpn',muse:true,dots:true,account:1,continuousReviews:10},interfaces:[]}})
    }
    if(!/^(?:[\w-]+\.(?:css|js|webp))?$/.test(name))return r.fulfill({body:''})
    return r.fulfill({path:path.join(root,name==='client.js'?'admin.js':name||'index.html')})
  })
  await p.goto(p.base)
  await p.readyVisuals()
  await p.evaluate(()=>{
    window.pickleChat={read:async()=>[],attach(){},subscribe:()=>()=>{}}
    const frame=document.createElement('iframe')
    frame.src='/app-ai-relay/mock/'
    frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10000'
    frame.onload=()=>syncOneFrameVisuals(frame)
    document.body.appendChild(frame)
  })
  const frame=await (await p.waitForSelector('iframe[src="/app-ai-relay/mock/"]')).contentFrame()
  await frame.click('#integratedTab')
  await frame.waitForSelector('#flowForm')
  await shot('AI Relay · 작성',frame)
  await frame.click('#flowTalk')
  await frame.click('#flowAccess summary')
  await shot('AI Relay · 토의',frame)
  await frame.click('#configTab')
  await shot('AI Relay · 설정',frame)
}
