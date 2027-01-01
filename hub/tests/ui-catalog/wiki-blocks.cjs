module.exports=async(p,shot,open,panel,index)=>{
  await p.route(p.base+'/mermaid.js',r=>r.fulfill({
    path:require.resolve('../../vendor/mermaid.js'),contentType:'text/javascript'
  }))
  const home=index.pages[0]
  index.pages=[home,...require('./wiki-pages.cjs').map(([id,title,rows])=>({
    id,title,parent:home.id,updatedAt:home.updatedAt,body:rows.join('\n\n'),format:id==='rich'?'html':'markdown'
  }))]
  await open()
  const side=panel.locator('.wiki-layout > details')
  const article=panel.locator('.group-note-preview')
  async function show(id){
    await side.waitFor()
    if(!await side.evaluate(el=>el.open))await side.locator('summary').click()
    await side.locator('[data-page='+id+']').click()
  }
  await show('tabs')
  await article.getByRole('button',{name:'디자인',exact:true}).click()
  await article.locator('[data-kind=탭] [aria-pressed=true]').filter({hasText:'디자인'}).waitFor()
  await shot('위키 · 탭과 카드')
  await show('notice')
  await article.locator('summary').first().click()
  await article.locator('details[open] > div').waitFor()
  await shot('위키 · 토글과 콜아웃')
  await show('code')
  await article.locator('.codeblk pre').nth(1).waitFor()
  await shot('위키 · 코드 블록')
  await show('stats')
  await article.locator('math').waitFor()
  await article.locator('meter').nth(2).waitFor()
  await shot('위키 · 수식과 차트')
  await show('links')
  await article.locator('.wiki-related [data-page=notice]').waitFor()
  await shot('위키 · 문서 참조')
  await show('diagram')
  await article.locator('.mermaid-host.ready svg').waitFor({timeout:20000})
  await article.locator('.mermaid-card').scrollIntoViewIfNeeded()
  await shot('위키 · 다이어그램')
  await show('rich')
  await panel.locator('[data-note-mode]').click()
  await panel.locator('.wiki-rich').focus()
  await p.keyboard.press('Control+End')
  await p.keyboard.insertText(' 예정')
  await p.keyboard.press('Control+Home')
  await p.keyboard.press('Shift+End')
  await panel.locator('.wiki-tools button').last().waitFor()
  await shot('위키 · HTML 서식 편집')
}
