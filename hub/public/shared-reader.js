'use strict';
if(typeof module!=='undefined'&&module.exports)module.exports={wikiSection,wikiMerge};
function wikiLink(id){return '[['+id.slice(0,-3)+']]'}
function wikiSection(page,id,body,raw,ids,tools={wikiEvidence}){
  if(page&&!page.revision)throw Error('편집할 수 없는 문서입니다. '+id);
  const [category,file]=id.split('/'),title=file.slice(0,-3);
  const begin='<!-- hub-wiki:start -->',end='<!-- hub-wiki:end -->';
  const old=page?.text??('# '+title+'\n');
  const start=old.indexOf(begin),stop=old.indexOf(end);
  if((start!==-1||stop!==-1)&&(start<0||stop<start||start!==old.lastIndexOf(begin)||stop!==old.lastIndexOf(end)))throw Error('자동 갱신 영역을 확인하세요. '+id);
  if(body.includes('<!-- hub-wiki:'))throw Error('AI 응답에 예약된 표시가 포함돼 있습니다.');
  const previous=start<0?'':old.slice(start,stop);
  const links=new Set([...(previous.match(/\[\[[^\]\n]+\]\]/g)||[]),wikiLink(raw),...ids.filter(x=>x!==id).map(wikiLink)]);
  const checked=tools.wikiEvidence(body,links);
  if(checked.rejected)throw Error('AI가 확인되지 않은 문서를 인용했습니다. 다시 학습하세요.');
  const block=[begin,checked.text.trim(),'출처: '+[...links].join(' · '),end].join('\n\n');
  const text=start<0?old+'\n'+block+'\n':old.slice(0,start)+block+old.slice(stop+end.length);
  if(new TextEncoder().encode(text).length>65536)throw Error('문서 크기 한도를 넘었습니다. '+id);
  return {title,category,id:page?.id,revision:page?.revision,text};
}
async function wikiMerge(ask,page,id,ids,raw,summary,tools={wikiDigest,wikiEvidence}){
  const before=(page?.text||'').replace(/^<!-- wiki-source:.* -->$/gm,'');
  const previous=await tools.wikiDigest(ask,before,()=>{},1500);
  const result=await ask('해당 주제의 최신 지식 본문만 Markdown으로 작성하세요. 사용자 요청은 요구사항으로, 작업 응답은 보고된 결과로 구분하세요. 요청만으로 구현 완료로 간주하지 마세요. 명시적인 정책 변경은 이전 규칙을 대체하고 이전 규칙은 이력으로 구분하세요. 기존의 유효한 주장과 출처를 유지하고 중복은 통합하세요. 충돌은 기존·신규 주장과 각 근거를 대조하고 미확정으로 표시하세요. 연관 항목을 설명하고 확인할 질문을 제안하세요. 제목, 메타데이터, HTML 주석은 제외하세요.',{id,before:previous,raw,summary,related:ids});
  return wikiSection(page,id,result,raw,ids,tools);
}
function sharedReader(box,p,byId,show,saveTask,beforeNavigate){
  const labels=new Map();
  const key=s=>s.trim().normalize('NFC').toLowerCase().replace(/\.md$/,'');
  for(const id of p.out||[]){
    const page=byId?.get(id);
    if(!page)continue;
    for(const name of [id,id.split('/').pop(),page.title,...page.meta?.aliases||[]]){
      const k=key(name);
      labels.set(k,labels.has(k)&&labels.get(k)!==page?null:page);
    }
  }
  const original=String(p.text||'');
  const visible=original.replace(/<!--\s*(?:hub-wiki:(?:start|end)|wiki-source:[^>]*)\s*-->/g,m=>' '.repeat(m.length));
  const cleaned=visible.trim();
  const article=document.createElement('article');
  article.className='md shared-reading';
  article.beforeWikiNavigate=beforeNavigate;
  const marker='<!-- hub-format:html -->\n';
  const html=cleaned.startsWith(marker);
  const enhanced=html||/::|\/api\/wiki-media\?|\[[ xX]\]|```mermaid/.test(cleaned);
  if(enhanced){
    const offset=visible.indexOf(cleaned)+(html?marker.length:0);
    const toggle=saveTask&& (async(index,checked)=>{
      if(article.inert)return false;
      const at=offset+index;
      article.inert=true;
      try{return await saveTask(original.slice(0,at)+(checked?'x':' ')+original.slice(at+1))}
      finally{article.inert=false}
    });
    article.textContent='문서 불러오는 중…';
    import('./wiki-render.js').then(({render})=>{
      render(article,html?cleaned.slice(marker.length):cleaned,html,toggle);connect();
    }).catch(()=>{article.textContent=cleaned});
  }else if(typeof md==='function'){
    article.innerHTML=md(cleaned);
  }
  else{
    const pre=document.createElement('pre');
    pre.textContent=cleaned;
    article.append(pre);
  }
  if(!enhanced)connect();
  box.append(article);
  function connect(){
    const first=!html&&box.hasAttribute('data-doc')&&article.querySelector(':scope > .md > h2:first-child');
    if(first&&!first.id&&!first.childElementCount&&first.textContent===p.title&&!p.title.includes('[['))first.hidden=true;
    if(!labels.size||typeof document.createTreeWalker!=='function')return;
    const unresolved=new Set([...(p.broken||[]),...(p.ambiguous||[])]);
    const re=/\[\[([^\]#|\n]+)(?:#([^\]|\n]*))?(?:\|([^\]\n]*))?\]\]/g;
    const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT);
    const nodes=[];
    let n;
    while((n=walker.nextNode())){
      if(n.parentElement?.closest('pre,code,button,a'))continue;
      if(n.nodeValue&&n.nodeValue.includes('[['))nodes.push(n);
    }
    for(const node of nodes){
      const text=node.nodeValue;
      re.lastIndex=0;
      let start=0,changed=false;
      const frag=document.createDocumentFragment();
      for(const m of text.matchAll(re)){
        const name=key(m[1]),target=labels.get(name);
        if(!target||unresolved.has(name))continue;
        if(m[2]!==undefined&&unresolved.has(name+'#'+m[2].trim().normalize('NFC')))continue;
        changed=true;
        if(m.index>start)frag.append(text.slice(start,m.index));
        const b=document.createElement('button');
        b.type='button';b.className='ghost';b.textContent=m[3]||m[1];
        b.onclick=()=>show(target);
        frag.append(b);
        start=m.index+m[0].length;
      }
      if(!changed)continue;
      if(start<text.length)frag.append(text.slice(start));
      node.replaceWith(frag);
    }
  }
}
