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
async function sharedEditor(call,reload,page,draft={},catalog){
  const topDrawer=()=>Array.from(document.querySelectorAll('.drw-backdrop')).at(-1);
  const owner=topDrawer();
  const {wikiEditor,editorHTML}=await import('./wiki-editor.js');
  if(topDrawer()!==owner)return;
  const marker='<!-- hub-format:html -->\n';
  let dirty=!!draft.text,saving=false;
  const d=openDrawer({title:page?'공용 문서 편집':'공용 문서 만들기',width:760,focus:true,
    beforeClose:()=>!saving&&(!dirty||confirmHubMessage('저장하지 않은 변경 사항을 버릴까요?')),
    bodyHTML:`<div class="shared-editor">
      <small>이 허브의 사용자가 함께 읽고 편집합니다. 개인 정보와 인증 정보는 제외하세요.</small>
      <label>문서 이름<input maxlength="100" placeholder="예: 배포 기준"></label>
      <label data-category>저장할 분류<select>
        <option value="concepts">주제</option><option value="entities">인물 · 도구</option>
        <option value="comparisons">비교</option><option value="queries">질문 · 답변</option>
        <option value="raw">원문 보관 · 저장 후 읽기 전용</option>
      </select></label>
      ${editorHTML}
      <p role="status"></p></div>`,
    footerHTML:'<button data-drw-close>취소</button><button class="primary" data-publish>공용으로 저장</button>'});
  const q=s=>d.querySelector(s),name=q('input'),text=q('textarea'),msg=q('[role=status]');
  name.value=page?.id.slice(0,-3)||draft.title||'';
  name.disabled=!!page;
  q('[data-category]').hidden=!!page;
  q('[data-category] select').value=draft.category||'concepts';
  text.removeAttribute('maxlength');
  const category=q('[data-category] select');
  const content=()=>(q('[data-format]').value==='html'?marker:'')+text.value;
  const change=()=>{dirty=true;msg.textContent='저장 안 됨'};
  const editor=wikiEditor(q,change,()=>{
    if(!page||dirty)return toast('현재 문서를 저장한 뒤 연결 문서를 추가하세요.');
    sharedEditor(call,reload,null,{text:'상위 문서: '+wikiLink(page.id)+'\n\n'});
  });
  const load=value=>editor.load(value.startsWith(marker)?
    {body:value.slice(marker.length),format:'html'}:{body:value,format:'markdown'});
  load(draft.text??page?.text??'');
  name.oninput=category.onchange=change;
  const links=q('[data-crosslink]');
  links.add(new Option('문서 연결',''));
  (catalog?Promise.resolve({pages:catalog}):call('list')).then(({pages})=>{
    if(!links.isConnected)return;
    for(const item of pages||[])if(item.id!==page?.id)links.add(new Option(item.title||item.id,item.id.slice(0,-3)));
  }).catch(()=>{links.disabled=true});
  d.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
      e.preventDefault();q('[data-publish]').click();
    }
  });
  q('[data-publish]').onclick=async()=>{
    if(q('.wk-editor').ariaBusy==='true')return toast('첨부가 끝나면 저장하세요.');
    q('.shared-editor').inert=true;
    saving=text.readOnly=q('[data-publish]').disabled=true;
    msg.textContent='저장 중…';
    try{
      const result=await call('save',{title:name.value,text:content(),id:page?.id,revision:page?.revision,category:q('[data-category] select').value});
      if(result.warning)toast(result.warning);
      d.close(true);await reload(result.id);
    }catch(e){msg.textContent=e.message}
    finally{q('.shared-editor').inert=false;saving=text.readOnly=q('[data-publish]').disabled=false}
  };
}
