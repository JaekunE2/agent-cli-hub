'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const calls=[];
  let dirty=true;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname==='/api/projects/ci'){
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({state:'passed',checks:[],pull:{url:'https://gitlab.com/org/repo/-/merge_requests/5',
        number:5,commit:'a'.repeat(40),review:'changes',state:'OPEN',mergedResult:true}}));
      return true;
    }
    if(url.pathname!=='/api/projects/review')return;
    if(url.searchParams.get('id')==='protected'){
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({ref:{url:'https://gitlab.com/org/repo/-/merge_requests/5',number:5,commit:'abc'},
        notes:[],watching:false,commit:'abc',reviewError:'MR 댓글 조회 권한이 필요합니다.'}));
      return true;
    }
    let raw='';for await(const chunk of req)raw+=chunk;
    calls.push(JSON.parse(raw));
    res.setHeader('content-type','application/json');
    const {action}=calls.at(-1);
    res.end(JSON.stringify(action==='unwatch'?{stopped:true}:action==='register'?{taskId:'task'}:
      {watching:action==='watch',branch:'change',commit:dirty?'':'abc',ref:{number:1,url:'https://fixture.invalid',commit:'abc'},notes:[{id:3,text:'<b>review</b>'}]}));
    return true;
  });
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.goto(app.url);
    await page.evaluate(()=>{
      window.stageReviewInChat=text=>{window.draft=text;return true;};
      const drawer=openDrawer({title:'test',bodyHTML:'<pre id="fixture"></pre><div id="comment"></div><div id="diagnosis"></div>'});
      const pre=drawer.querySelector('#fixture');
      const lines=['@@ -1 +1 @@','-old','+next'];
      lines.forEach(line=>{const el=document.createElement('div');el.textContent=line;pre.append(el);});
      mountDiffComments(pre,{lines,file:'a.js',version:'abc'});
      mountForgeReview(drawer,'id=abc');
      previewFailure(drawer.querySelector('#diagnosis'),{results:[{device:'mobile',passed:false,error:'failure',incidents:['HTTP 500'],network:[{step:1,method:'POST',status:500,ms:425}]}],steps:[{type:'fill',selector:'input',text:'sensitive'}]}, {}, 'index.html');
    });
    await page.locator('#fixture div').nth(1).press('Enter');
    await page.locator('#fixture div').nth(2).click({modifiers:['Shift']});
    await page.fill('#comment input','fix');
    await page.locator('#comment input').press('Enter');
    assert.match(await page.evaluate(()=>window.draft),/-old\n\+next/);
    await page.click('#diagnosis button');
    const draft=await page.evaluate(()=>window.draft);
    assert.match(draft,/HTTP 500/);
    assert.match(draft,/1단계 · POST · 500 · 425ms/);
    assert.doesNotMatch(draft,/sensitive/);
    await page.getByText(/읽기 전용/).waitFor();
    assert.equal(calls[0].action,'inspect');
    assert.equal(await page.locator('.drw-body section b').count(),0);
    assert.ok(await page.getByText('검토 카드 등록',{exact:true}).isDisabled());
    dirty=false;
    await page.getByText('리뷰 새로고침').click();
    await page.getByText('검토 카드 등록',{exact:true}).click();
    await page.getByText('프로젝트 검토 대기 카드에 등록했습니다.').waitFor();
    assert.equal(calls[2].noteId,3);
    await page.getByText('이 커밋의 새 리뷰 자동 등록').click();
    await page.click('.hub-confirm [value=ok]');
    await page.getByText('리뷰 자동 등록 끄기').click();
    await page.getByText('리뷰 자동 등록을 껐습니다.').waitFor();
    assert.deepEqual(calls.slice(-2).map(c=>c.action),['watch','unwatch']);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>openProjectCi('protected'));
    await page.getByText('MR 댓글 조회 권한이 필요합니다.').waitFor();
    await page.getByText('CI 통과 · 수정 요청 · 임시 병합 커밋 검증').waitFor();
    assert.equal(await page.getByText('이 커밋의 새 리뷰 자동 등록').count(),0);
    assert.equal(await page.getByText('MR #5',{exact:true}).count(),1);
    console.log('PASS review and diagnosis drafts, GitLab permission and merged result');
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
