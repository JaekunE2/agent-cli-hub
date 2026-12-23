module.exports=async function screens(p,shot){
  const view=(kind,tab)=>p.evaluate(([kind,tab])=>select({kind,...(tab?{id:'2'}:{})},tab,true),[kind,tab])
  for(const [id,title] of Object.entries({home:'홈',terms:'작업 세션',projects:'프로젝트',usage:'사용량',gpu:'GPU',calendar:'캘린더',schedules:'예약',apps:'앱',research:'리서치',vault:'공통 자원',search:'검색'})){
    await view(id)
    if(id==='gpu')await p.evaluate(()=>{
      state.gpu={gpus:[{index:0,name:'Test GPU',key:'local:0',host:'local',util:73,usedMB:5120,totalMB:12000}],servers:[],waiting:[],running:[]}
      viewGpu()
    })
    await shot(title)
  }
  for(const [tab,title] of Object.entries({screen:'터미널',files:'산출물',floorplan:'창',chat:'채팅'})){
    await view('term',tab)
    await shot(title)
  }
  await p.evaluate(()=>openCommandPalette('git'))
  await shot('빠른 이동')
  await p.press('#cmdkIn','Enter')
  await p.locator('[data-gr-commit-msg]').waitFor({timeout:3000}).catch(()=>{})
  if(await p.locator('[data-gr-commit-msg]').count())await shot('Git')
  await p.keyboard.press('Escape')
  await p.goto(p.base+'/?open=appearance')
  await p.waitForFunction(()=>window.hubSakuga?.enabled()&&document.querySelector('#skSearch'))
  await shot('설정')
  const names=await p.locator('.settings-index button[aria-controls]').evaluateAll(list=>list.map(el=>el.getAttribute('aria-controls')))
  for(const id of names){
    const nav=p.locator('.settings-index [aria-controls='+id+']')
    await nav.click()
    const panel=p.locator('#'+id)
    const title=(await nav.innerText()).trim().split('\n')[0]
    await panel.evaluate(el=>el.scrollIntoView({block:'start'}))
    await shot('설정 · '+title)
    for(const toggle of await panel.locator('button.settings-disclosure').all()){
      const label=await toggle.evaluate(el=>{
        if(el.getAttribute('aria-expanded')==='false')el.click()
        el.closest('.settings-group').scrollIntoView({block:'start'})
        return (el.querySelector('.settings-label')||el).innerText.split('\n')[0]
      })
      await shot('설정 · '+label)
    }
  }
  await p.evaluate(()=>openNewTermDrawer('D:/demo',null,'codex'))
  await shot('새 세션')
}
