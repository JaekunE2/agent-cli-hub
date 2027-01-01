const blocks={'탭과 카드':'tabs','토글과 콜아웃':'notice','코드 블록':'code','수식과 차트':'stats',
  '문서 참조':'links','다이어그램':'diagram','HTML 서식 편집':'rich'}
module.exports=async(p,row,act)=>{
  const screen=row.screen.slice('위키 · '.length)
  const id=blocks[screen]
  await require('./wiki-seed.cjs')(p,!!id)
  await p.route(p.base+'/mermaid.js',r=>r.fulfill({
    path:require.resolve('../../vendor/mermaid.js'),contentType:'text/javascript'
  }))
  await p.evaluate(async()=>{
    await select({kind:'home'},undefined,true)
    const {showWiki}=await import('/group-wiki.js')
    showWiki({id:'team',name:'개발 위키'},document.body)
  })
  const panel=p.locator('.drw-panel:has(.wiki-layout)')
  const q=s=>panel.locator(s)
  await q('[data-history]').waitFor()
  if(id)await q('.wiki-layout > details [data-page='+id+']').click()
  if(id==='tabs')await q('.group-note-preview').getByRole('button',{name:'디자인',exact:true}).click()
  if(id==='notice')await q('.group-note-preview summary').first().click()
  const ready={code:'.codeblk pre',stats:'meter',links:'.wiki-related [data-page=notice]',
    tabs:'[data-kind=탭] [aria-pressed=true]',notice:'details[open] > div'}
  if(ready[id])await q('.group-note-preview '+ready[id]).last().waitFor()
  if(id==='diagram'){
    await q('.mermaid-host.ready svg').waitFor({timeout:20000})
    await q('.mermaid-card').scrollIntoViewIfNeeded()
  }
  if(screen==='버전 기록'||screen==='휴지통'){
    const bin=screen==='휴지통'
    await q(bin?'[data-bin]':'[data-history]').click()
    await p.locator(bin?'.wiki-record [data-restore]':'.wiki-record [data-version]').waitFor()
  }
  if(id==='rich'||screen==='편집'||screen==='블록 삽입'){
    await q('[data-note-mode]').click()
    if(id==='rich'){
      await q('.wiki-rich').focus()
      await p.keyboard.press('Control+End')
      await p.keyboard.insertText(' 예정')
      await p.keyboard.press('Control+Home')
      await p.keyboard.press('Shift+End')
      await q('.wiki-tools button').last().waitFor()
      if(row.label==='다시 실행'){
        await q('[data-cmd="undo"]').click()
        if((await q('.wiki-rich').innerText()).includes(' 예정'))throw Error('Undo did not remove the edit')
      }
    }else if(screen==='블록 삽입'){
      await q('[data-insert]').click()
      await q('.wk-menu[open]').waitFor()
    }else await q('.wk-editor textarea').waitFor()
  }
  const result=await act(p)
  if(id==='rich'&&row.label==='다시 실행'&&!(await q('.wiki-rich').innerText()).includes(' 예정')){
    throw Error('Redo did not restore the edit')
  }
  return result
}
