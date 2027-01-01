module.exports=async(p,base,theme)=>{
  p.base=base
  await p.addInitScript(require('./contrast.cjs'))
  await p.route('**/*', async r=>{
    const u=new URL(r.request().url())
    if(u.origin!==base)return r.abort()
    const path=u.pathname
    const give=json=>r.fulfill({json})
    if(path==='/api/delegation/config')return give({config:{mode:'auto',allowedAgents:['codex','agy'],maxCallsPerSession:3,maxCallsPerDay:30}})
    if(path==='/api/overview'){
      const data=await (await r.fetch()).json()
      data.terms[1].sessionId='aaaaaaaa-bbbb-cccc-dddd-000000000001'
      return give(data)
    }
    if(path==='/api/usage')return give({available:true,generatedAt:Date.now(),accounts:['Claude','ChatGPT'].map(provider=>({provider,label:'Demo',ok:true,meters:[{name:'5시간',usedPercent:30}]}))})
    if(path==='/api/transcript')return give({messages:[{role:'user',text:'변경 내용을 알려줘.'},{role:'assistant',text:'## 변경 내역\n\n- 모바일 화면 정리\n- 선택 상태 확인\n\n`demo.js`'}],total:2,size:2})
    if(path==='/api/code/find')return give({ok:true,files:['demo.js'],engine:'workspace'})
    if(path==='/api/project-memory'&&r.request().method()==='GET')return give({root:null,bytes:0,notes:0})
    if(path==='/api/artifacts')return give({items:[{name:'report.txt',path:'D:/demo/report.txt',kind:'text',ext:'txt',size:12}]})
    if(path.startsWith('/api/git/'))return give({ok:true,branch:'main',root:'demo',origin:null,commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}],local:['main','feature/demo'],remote:['other'],saves:[],head:'abc'})
    return r.continue()
  })
  await p.goto(base+'/?open=appearance')
  await p.waitForFunction(()=>booted&&state.terms.length)
  await p.evaluate(t=>{
    applyTheme(t)
    applyStyle('sakuga')
    hubMotion.setMotion('standard')
    hubVfx.setLevel('vivid')
    applyNavEffect('full',true)
  },theme)
  // Matrix and Neural render their own effects in place of Sakuga.
  p.readyVisuals=()=>p.waitForFunction(t=>{
    if(!booted)return false
    const {theme,style}=document.documentElement.dataset
    if(theme!==t)return false
    return ['neural','matrix'].includes(t)?!style:window.hubSakuga?.enabled()
  },theme)
  await p.readyVisuals()
}
