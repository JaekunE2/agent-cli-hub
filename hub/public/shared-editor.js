'use strict';
if(typeof module!=='undefined'&&module.exports)module.exports={wikiIngest};
async function wikiIngest({pages,call,ask,status,schema},title,text,tools={wikiDigest,wikiMatches,wikiJSON,wikiMerge,wikiSection,wikiEvidence}){
  title=title.normalize('NFC');
  const raw='raw/'+title+'.md';
  const prior=pages.find(p=>p.id===raw);
  if(prior&&prior.text.replace(/\r\n/g,'\n')!==text.replace(/\r\n/g,'\n'))throw Error('이 이름으로 보관한 다른 원문이 있습니다. 새 이름을 입력하세요.');
  if(!prior){
    await call('save',{title,category:'raw',text});
    pages=(await call('list')).pages;
  }
  const source=pages.find(p=>p.id===raw);
  if(!source?.sourceHash||source.text!==text.replace(/\r\n/g,'\n').replace(/^\uFEFF/,''))throw Error('원문을 다시 확인하세요.');
  status('보관된 원문과 기존 지식을 대조하고 있습니다…');
  const summary=await tools.wikiDigest(ask,text,status);
  const knowledge=pages.filter(p=>/^(concepts|entities|comparisons)\//.test(p.id));
  const related=tools.wikiMatches(knowledge,title+' '+summary);
  const catalog=[...new Set([...related,...knowledge])].slice(0,50).map(p=>p.id);
  const rules=JSON.stringify(schema||'').length<1000?schema:undefined;
  while(catalog.length&&JSON.stringify({title,summary,catalog,rules}).length>5250)catalog.pop();
  const plan=tools.wikiJSON(await ask('rules에서 문서 분류와 작성 관례만 참고하세요. 원문에서 갱신할 주제, 인물, 도구, 비교 문서를 1~5개 고릅니다. 기존 항목을 우선 재사용하고 같은 개념의 새 이름을 만들지 마세요. JSON만 반환하세요. {"pages":["concepts/주제.md","entities/이름.md"],"summary":"핵심 요약"}',{title,summary,catalog,rules}));
  if(!Array.isArray(plan?.pages)||!plan.pages.length||plan.pages.length>5||typeof plan.summary!=='string'||!plan.summary.trim())throw Error('AI가 갱신할 문서를 제시하지 않았습니다.');
  const sourceId='concepts/자료 · '+title+'.md';
  const affected=knowledge.filter(p=>p.changedSources?.includes(raw)&&p.id!==sourceId).map(p=>p.id);
  const ids=[...new Set([...affected,...plan.pages.map(id=>{
    if(typeof id!=='string'||!/^(concepts|entities|comparisons)\/[^\\/:*?"<>|#\[\]^\x00-\x1f]{1,90}\.md$/.test(id))throw Error('올바르지 않은 문서 이름입니다.');
    return knowledge.find(p=>p.id.toLowerCase()===id.toLowerCase())?.id||id.normalize('NFC');
  })])].slice(0,5);
  const updates=[];
  for(const id of ids){
    status('지식 통합 '+(updates.length+1)+' / '+ids.length+' · '+id);
    updates.push(await tools.wikiMerge(ask,knowledge.find(p=>p.id===id),id,ids,raw,summary,tools));
  }
  if(!ids.includes(sourceId)){
    const note=knowledge.find(p=>p.id===sourceId);
    updates.push(tools.wikiSection(note,sourceId,plan.summary,raw,ids,tools));
  }
  status('원문 버전과 변경 문서를 확인하고 있습니다…');
  await call('compile',{raw,sourceHash:source.sourceHash,items:updates});
  return updates.map(u=>u.category+'/'+u.title+'.md');
}
function sharedEditor(call,reload,page,draft={}){
  let dirty=!!draft.text,saving=false;
  const d=openDrawer({title:page?'공용 문서 편집':'공용 문서 만들기',width:760,focus:true,
    beforeClose:()=>!saving&&(!dirty||confirmHubMessage('작성 중인 공용 문서를 닫을까요?')),
    bodyHTML:`<div class="shared-editor">
      <small>이 허브의 사용자가 함께 읽고 편집합니다. 개인 정보와 인증 정보는 제외하세요.</small>
      <label>문서 이름<input maxlength="100" placeholder="예: 배포 기준"></label>
      <label data-category>저장할 분류<select>
        <option value="concepts">주제</option><option value="entities">인물 · 도구</option>
        <option value="comparisons">비교</option><option value="queries">질문 · 답변</option>
        <option value="raw">원문 보관 · 저장 후 읽기 전용</option>
      </select></label>
      <label>본문<textarea rows="12" placeholder="내용을 작성하세요. Markdown을 사용할 수 있습니다."></textarea></label>
      <small>다른 위키 문서를 연결하려면 [[문서 이름]]을 입력하세요.</small>
      <select hidden aria-label="이전 버전 불러오기"></select><p role="status"></p></div>`,
    footerHTML:'<button data-drw-close>취소</button><button class="primary" data-publish>공용으로 저장</button>'});
  const q=s=>d.querySelector(s),name=q('input'),text=q('textarea'),versions=q('[aria-label="이전 버전 불러오기"]'),msg=q('[role=status]');
  name.value=page?.id.slice(0,-3)||draft.title||'';
  name.disabled=!!page;
  q('[data-category]').hidden=!!page;
  q('[data-category] select').value=draft.category||'concepts';
  text.value=draft.text??page?.text??'';
  name.oninput=text.oninput=()=>{dirty=true};
  const history=version=>call('history',{id:page.id,version});
  if(page)history().then(data=>{
    if(!data.versions.length)return;
    versions.hidden=false;
    versions.add(new Option('이전 버전 불러오기',''));
    for(const id of data.versions)versions.add(new Option(new Date(+id.slice(0,13)).toLocaleString(),id));
  }).catch(e=>msg.textContent=e.message);
  versions.onchange=async()=>{
    const id=versions.value;
    versions.value='';
    if(!id||saving||dirty&&!await confirmHubMessage('작성 중인 본문을 이전 버전으로 바꿀까요?'))return;
    const before=text.value;
    try{
      const result=await history(id);
      if(text.value!==before||saving)return;
      text.value=result.text;dirty=true;
      msg.textContent='이전 버전을 불러왔습니다. 저장하면 반영됩니다.';
    }catch(e){msg.textContent=e.message}
  };
  q('[data-publish]').onclick=async()=>{
    saving=text.readOnly=q('[data-publish]').disabled=true;
    msg.textContent='저장 중…';
    try{
      const result=await call('save',{title:name.value,text:text.value,id:page?.id,revision:page?.revision,category:q('[data-category] select').value});
      if(result.warning)toast(result.warning);
      d.close(true);await reload(result.id);
    }catch(e){msg.textContent=e.message}
    finally{saving=text.readOnly=q('[data-publish]').disabled=false}
  };
}
