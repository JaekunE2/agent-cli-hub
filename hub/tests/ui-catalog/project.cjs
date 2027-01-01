module.exports=async(p,shot)=>{
  await p.goto(p.base+'/#home')
  await p.waitForFunction(()=>booted)
  await p.readyVisuals()
  const route=p.base+'/api/local-llm/servers*'
  const respond=r=>r.fulfill({json:new URL(r.request().url()).search
    ?{efforts:['auto','high']}:{servers:[{id:'dev',label:'개발 서버',models:['Qwen3-8B']}]}})
  await p.route(route,respond)
  const before=await p.evaluate(()=>{
    const previous=state.features
    state.features={...previous,projectExecutionV3:true,projectPlanApproval:true,projectAutoModel:true}
    select({kind:'projects'},undefined,true)
    return previous
  })
  const d=p.locator('.pj-dialog[open]')
  try{
    await p.locator('#firstProject').click()
    await d.locator('[name=name]').fill('검색 화면 개선')
    await d.locator('[name=goal]').fill('검색 결과와 필터를 모바일에서도 읽기 쉽게 정리합니다.')
    await d.locator('[name=planFirst]').check()
    const options=d.locator('.pj-project-options')
    const modes=options.locator('[data-project-execution]')
    const manual=options.locator('[data-manual-model]')
    const frame=async(el,name,target)=>{
      await el.evaluate(n=>{
        n.scrollIntoView({block:'start',behavior:'instant'})
        n.closest('dialog').scrollTop-=10
      })
      const visible=await d.locator(target).evaluate(n=>{
        const r=n.getBoundingClientRect(),d=n.closest('dialog')
        return d.scrollWidth<=d.clientWidth+1&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      })
      if(!visible)throw Error('프로젝트 설정이 화면 밖에 있습니다. '+name)
      await shot('프로젝트 · '+name)
    }
    await options.locator(':scope > summary').click()
    await manual.locator('[name=modelPick]').selectOption('gpt-6.3-astra')
    await manual.locator('[name=effort]').selectOption('high')
    await manual.locator('[name=fastMode]').check()
    await frame(d.locator('label:has([name=planFirst])'),'수동 Fast 설정','[data-manual-model] [name=fastMode]')

    const toggle=modes.locator('summary')
    await toggle.click()
    const plan=modes.locator('[data-target=plan]')
    await plan.locator('[name=agent]').selectOption('local')
    await plan.locator('[name=apiEffort]').selectOption('high')
    await modes.locator('[data-target=card] [name=agent]').selectOption('claude-api')
    await frame(toggle,'단계별 API 설정','[data-target=card] [name=agent]')

    await toggle.click()
    await options.locator('[name=autoModel]').check()
    await manual.waitFor({state:'hidden'})
    await frame(d.locator('label:has([name=goal])'),'자동 모델 설정','[name=autoModel]')
  }finally{
    if(await d.isVisible())await p.keyboard.press('Escape')
    await p.unroute(route,respond)
    await p.evaluate(v=>{state.features=v},before)
  }
  await p.goto(p.base+'/#home')
  await p.waitForFunction(()=>booted)
}
