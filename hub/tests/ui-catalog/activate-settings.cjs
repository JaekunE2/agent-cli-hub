'use strict'
module.exports=async(p,row,act)=>{
  if(row.screen==='새 세션'){
    await p.evaluate(()=>openNewTermDrawer('D:/demo',null,'codex'))
    if(['button#nPickDir','input#nCwd'].includes(row.key))return require('./new-session-path.cjs')(p,row,act)
  }else if(row.screen!=='설정'){
    await p.evaluate(screen=>{
      const name=screen.slice('설정 · '.length)
      const nav=[...document.querySelectorAll('.settings-index button[aria-controls]')]
      const tab=nav.find(b=>b.textContent.trim()===name)
      const disclosure=tab?null:[...document.querySelectorAll('.settings-block button.settings-disclosure')]
        .find(b=>b.querySelector('.settings-label>span')?.textContent.trim()===name)
      const section=tab?document.getElementById(tab.getAttribute('aria-controls')):disclosure?.closest('.settings-block')
      if(!section)throw Error('Unknown settings screen '+screen)
      const trigger=tab||nav.find(b=>b.getAttribute('aria-controls')===section.id)
      trigger.click()
      section.scrollIntoView({block:'start'})
      // Earlier disclosures in this section stay expanded in screens.cjs.
      if(disclosure)for(const button of section.querySelectorAll('button.settings-disclosure')){
        if(button.getAttribute('aria-expanded')==='false')button.click()
        button.closest('.settings-group').scrollIntoView({block:'start'})
        if(button===disclosure)break
      }
    },row.screen)
  }
  if(row.key==='button.ghost.settings-disclosure'){
    // A narrow settings index may cover the preceding disclosure after expanding its neighbour.
    await p.evaluate(title=>{
      const target=[...document.querySelectorAll('.settings-disclosure')].find(el=>{
        const name=el.querySelector('.settings-label>span')?.textContent.trim()
        return name&&el.getClientRects().length&&title.startsWith(name)
      })
      target?.scrollIntoView({block:'center',behavior:'instant'})
    },row.label)
  }
  const find=row.key==='button[data-everything-find]'
  const replay=row.key==='button#neuralReplay'
  if(find)await p.route('**/api/code/search-settings**',r=>r.fulfill({json:{
    desktop:{running:true},candidate:'D:/demo/es.exe'
  }}))
  if(replay){
    // Let the opening animation finish before measuring the replay.
    await p.waitForTimeout(2000)
    await p.locator('#neuralReplay canvas').evaluate(c=>{
      window.replayChanged=false
      const button=c.closest('button')
      button.addEventListener('click',()=>{
        const before=c.toDataURL()
        requestAnimationFrame(()=>{window.replayChanged=before!==c.toDataURL()})
      },{capture:true,once:true})
    })
  }
  if(row.key==='button[data-memory-refresh]')return require('./memory-refresh.cjs')(p,act)
  const result=await act(p)
  if(result.ok&&find){
    await p.waitForFunction(()=>document.querySelector('#everythingExe')?.value==='D:/demo/es.exe')
    result.events.push('path-detected')
  }
  if(result.ok&&replay){
    await p.waitForFunction(()=>window.replayChanged)
    result.events.push('replayed')
  }
  return result
}
