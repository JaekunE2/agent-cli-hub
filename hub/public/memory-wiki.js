'use strict';
function openMemoryWiki(request,attach,shared){
  loadWikiStyle();
  const d=openDrawer({title:shared?'공용 LLM 위키':'LLM 위키 · 프로젝트 기억',width:980,focus:true,bodyHTML:`
    <div class="mw-grid">
      <nav class="mw-tabs" aria-label="공용 위키" hidden>
        <button type="button" class="ghost" data-wiki-pages>공용 문서</button>
        <button type="button" class="ghost" data-wiki-switch>저장소 및 AI 설정</button>
      </nav>
      <div>
        <input type="search" placeholder="제목 · 경로 · 본문 검색" aria-label="위키 검색">
        <select aria-label="문서 점검"></select>
        ${shared?'<select data-scope aria-label="문서 분류" hidden></select>':''}
        <p class="ums" role="status">문서를 확인하고 있습니다…</p>
        <div data-shared-tools class="mw-links" hidden></div>
        <div data-results></div>
      </div>
      <div data-doc></div>
    </div>`,footerHTML:'<button data-refresh>새로고침</button><button data-drw-close>닫기</button>'});
  const q=s=>d.querySelector(s),results=q('[data-results]'),doc=q('[data-doc]');
  const info=q('[role=status]'),search=q('input'),filter=q('select');
  const scopeFilter=q('[data-scope]')||document.createElement('select');
  const checks={changedSources:'원문 변경',needsLearning:'재학습 필요',broken:'끊어진 링크',ambiguous:'대상이 여러 개인 링크',noSource:'출처 미표시',isolated:'고립 문서',duplicate:'중복 제목',stale:'180일 이상 미수정',unlisted:'색인 누락'};
  const hit=(p,k)=>Array.isArray(p[k])?p[k].length:p[k];
  let pages=[],byId,current,notice='';
  function button(parent,label,fn){
    const b=document.createElement('button');
    b.textContent=label;b.className='ghost';b.onclick=fn;parent.append(b);return b;
  }
  const searchText=new WeakMap();
  let previousPages,previousKey,activeButton;
  function list(){
    const word=search.value.trim().normalize('NFC').toLowerCase();
    const scope=scopeFilter.value;
    const key=JSON.stringify([word,filter.value,scope]);
    if(previousPages===pages&&previousKey===key){
      activeButton?.setAttribute('aria-current','false');
      activeButton=Array.from(results.children).find(b=>b.value===current?.id);
      activeButton?.setAttribute('aria-current','page');
      return;
    }
    previousKey=key;previousPages=pages;
    activeButton=null;
    const fragment=document.createDocumentFragment();
    for(const p of pages){
      if(filter.value&&!hit(p,filter.value))continue;
      if(scope&&!p.id.startsWith(scope+'/'))continue;
      if(word){
        if(!searchText.has(p))searchText.set(p,[p.title,p.id,p.text,...p.meta?.tags||[],...p.meta?.aliases||[],...p.meta?.confidence||[],
          ...p.meta?.source||[],...p.meta?.sources||[]]
          .join('\n').normalize('NFC').toLowerCase());
        if(!searchText.get(p).includes(word))continue;
      }
      const b=button(fragment,p.title,()=>show(p));
      if(p.id===current?.id)activeButton=b;
      b.value=b.title=p.id;
      b.setAttribute('aria-current',b===activeButton?'page':'false');
      const sub=document.createElement('small');
      sub.textContent=p.id;b.append(sub);
    }
    results.replaceChildren(fragment);
    info.textContent=(pages.length?'표시 '+results.childElementCount+' / '+pages.length:shared?'아직 공용 문서가 없습니다.':'이 프로젝트에 저장한 Markdown 문서가 없습니다.')+notice;
  }
  function show(p){
    const jump=document.activeElement?.closest('[data-results], [data-doc]');
    current=p;doc.replaceChildren();list();
    const put=(tag,text)=>{
      const el=document.createElement(tag);el.textContent=text;doc.append(el);return el;
    };
    if(!p){
      if(!pages.length)return;
      put('p','검색 조건에 맞는 문서가 없습니다.');
      button(doc,'검색 초기화',()=>{
        search.value=filter.value=scopeFilter.value='';
        search.focus();
        applyFilters();
      });
      doc.scrollTop=0;
      return;
    }
    const heading=put('h2',p.title);
    heading.tabIndex=-1;
    const subParts=[p.id];
    if(p.mtime)subParts.push(new Date(p.mtime).toLocaleString(typeof uiLocale==='function'?uiLocale():undefined));
    put('small',subParts.join(' · '));
    const pills=document.createElement('div');
    pills.className='mw-links';
    const addPill=(label,cls='')=>{
      const el=document.createElement('span');
      el.className='badge'+(cls?' '+cls:'');
      el.textContent=label;
      pills.append(el);
    };
    if(p.meta){
      const {tags,confidence,source,sources}=p.meta;
      for(const t of tags||[])addPill('#'+t);
      if(confidence?.length)addPill('신뢰도 · '+confidence.join(', '));
      if(source||sources)addPill('출처 · '+[...source||[],...sources||[]].join(', '));
    }
    if(p.changedSources)addPill('원문 변경 · 자동 참조 제외','warn');
    if(p.needsLearning)addPill('재학습 필요','warn');
    const issues=Object.keys(checks).filter(k=>hit(p,k)&&k!=='changedSources'&&k!=='needsLearning');
    for(const k of issues)addPill(checks[k]+(Array.isArray(p[k])?' ('+p[k].length+')':''),'warn');
    if(pills.childElementCount)doc.append(pills);
    if(typeof sharedReader==='function')sharedReader(doc,p,byId,show,
      shared&&!shared.external&&p.revision&&!p.id.startsWith('raw/')?async text=>{
        if(current!==p)return false;
        const result=await shared.call('save',{id:p.id,title:p.id.slice(0,-3),category:p.id.split('/')[0],revision:p.revision,text});
        if(result.warning)toast(result.warning);
        if(current===p)await load();
      }:null,()=>d.close());
    else put('pre',p.text);
    if(!shared){
      const use=button(doc,'근거 추가 · 전달 전 검토',async()=>{
        const ref='[['+p.id.slice(0,-3)+']]';
        const text='출처: '+ref+'\n'+p.text.slice(0,3000)+(p.text.length>3000?'\n(이하 생략)':'');
        if(attach(text))await d.close();
        else use.textContent='12,000자를 넘습니다. 기존 내용을 줄여 주세요.';
      });
      use.className='primary';
    }
    const neighborIds=[...new Set([...p.out,...p.back])];
    if(neighborIds.length||issues.length||p.changedSources||p.needsLearning){
      const navBox=document.createElement('details');
      const navSummary=document.createElement('summary');
      navSummary.textContent='연결 문서 · 점검 정보'+(neighborIds.length?' ('+neighborIds.length+')':'');
      navBox.append(navSummary);
      if(p.changedSources){
        const w=document.createElement('p');
        w.textContent='원문 변경 · 재학습 전까지 자동 참조 제외 · '+p.changedSources.join(' · ');
        navBox.append(w);
      }
      if(p.needsLearning){
        const w=document.createElement('p');
        w.textContent='연결된 문서가 이전 원문을 사용 중입니다. 이 원문으로 다시 학습하세요.';
        navBox.append(w);
      }
      if(issues.length){
        const w=document.createElement('p');
        w.textContent=issues.map(k=>checks[k]+(Array.isArray(p[k])?' · '+p[k].join(', '):'')).join('\n');
        navBox.append(w);
      }
      const group=document.createElement('div');
      group.className='mw-links';
      if(p.out.length+p.back.length){
        const toggle=button(group,'연결 그래프',()=>{
          const on=group.classList.toggle('mw-graph');
          toggle.textContent=on?'목록으로':'연결 그래프';
          toggle.setAttribute('aria-pressed',String(on));
        });
        toggle.setAttribute('aria-pressed','false');
        const center=document.createElement('strong');
        center.textContent=p.title;
        group.append(center);
        const searchLinks=document.createElement('input');
        searchLinks.type='search';
        searchLinks.placeholder='연결 문서 제목 · 폴더로 필터';
        searchLinks.setAttribute('aria-label',searchLinks.placeholder);
        searchLinks.oninput=()=>{
          const term=searchLinks.value.trim().normalize('NFC').toLowerCase();
          for(const link of group.querySelectorAll('[data-neighbor]'))
            link.hidden=!link.dataset.neighbor.includes(term);
        };
        group.append(searchLinks);
      }
      const reaches=new Set([p.id]),queue=[p.id];
      while(queue.length){
        for(const parent of byId.get(queue.pop()).back){
          if(reaches.has(parent))continue;
          reaches.add(parent);queue.push(parent);
        }
      }
      for(const id of neighborIds){
        const type=p.out.includes(id)?p.back.includes(id)?'↔ 양방향':reaches.has(id)?'↻ 순환':'→ 연결':'← 역링크';
        const page=byId.get(id);
        const link=button(group,type+' · '+page.title,()=>show(page));
        link.title=id;
        link.dataset.neighbor=(page.title+' '+id).normalize('NFC').toLowerCase();
      }
      navBox.append(group);
      doc.append(navBox);
    }
    if(shared){
      const extra=document.createElement('details');
      const extraSum=document.createElement('summary');
      extraSum.textContent='AI 질문 · 종합 · 문서 작업';
      const extraHost=document.createElement('div');
      extra.append(extraSum,extraHost);
      doc.append(extra);
      sharedActions({doc:extraHost,page:p,byId,button,shared,reload:load,close:()=>d.close()});
    }
    doc.scrollTop=0;
    if(jump&&!doc.hidden)heading.focus({preventScroll:true});
  }
  const scrollPositions=[0,0];
  async function load(selected,returning=false){
    const refresh=q('[data-refresh]');
    if(returning&&((!shared.watch&&returning!=='jobs')||refresh.disabled||
      Array.from(document.querySelectorAll('.drw-backdrop')).pop()!==d||
      [...doc.querySelectorAll('input:not([type=checkbox]),textarea')].some(el=>el.value)))return;
    const previous=shared?.binding,filters=previousKey;
    refresh.disabled=true;
    if(!returning)info.textContent='문서를 확인하고 있습니다…';
    try{
      const data=await request('wiki');
      if(!d.isConnected)return;
      if(returning===true&&(!data.version||data.unchanged)&&previous===data.binding&&data.available&&pages.length===data.pages.length&&
          data.pages.every(p=>byId.get(p.id)?.mtime===p.mtime&&byId.get(p.id)?.text===p.text))return;
      const keep=previous===data.binding&&(returning||(!selected&&filters!==previousKey));
      const reading=!selected&&previous===data.binding&&current?.id;
      const readingTop=doc.scrollTop;
      const check=filter.value,category=scopeFilter.value;
      previousPages=null;
      pages=data.pages.sort((a,b)=>b.mtime-a.mtime);
      notice=(data.skipped?(data.limits?' · 일부 제외됨 (최대 2,000개, 파일당 64KiB, 합계 16MiB)':' · 일부 제외됨 (최대 500개, 파일당 64KB, 합계 4MB)'):'')+(data.indexed||!pages.length?'':' · 색인 비교 불가')+
        (data.indexMissing?' · 색인에만 있는 문서 '+data.indexMissing+'개':'');
      byId=new Map(pages.map(p=>[p.id,p]));
      filter.replaceChildren(new Option('전체 문서 · '+pages.length,''));
      for(const [k,label] of Object.entries(checks)){
        const unavailable=k==='unlisted'&&!data.indexed;
        const option=new Option(label+' · '+(unavailable?'비교 불가':pages.filter(p=>hit(p,k)).length),k);
        option.disabled=unavailable;filter.add(option);
      }
      if(!keep)search.value='';
      filter.value=keep?check:'';
      const scope=scopeFilter;
      scope.hidden=!data.external;
      scope.replaceChildren(new Option('전체 분류',''));
      search.placeholder=data.external?'제목 · 태그 · 신뢰도 · 출처 · 본문':'제목 · 경로 · 본문 검색';
      if(data.external){
        for(const [dir,title] of Object.entries({concepts:'주제',entities:'인물 · 도구',comparisons:'비교',queries:'질문 · 답변'})){
          scope.add(new Option(title+' · '+pages.filter(p=>p.id.startsWith(dir+'/')).length,dir));
        }
      }
      if(keep)scope.value=category;
      if(shared){
        const tools=q('[data-shared-tools]');
        tools.hidden=false;
        const grid=q('.mw-grid'),switcher=q('[data-wiki-switch]');
        const reader=q('[data-wiki-pages]'),pane=tools.parentElement;
        const configure=on=>{
          scrollPositions[Number(!!shared.settings)]=pane.scrollTop;
          shared.settings=!!(data.local&&on);
          grid.classList.toggle('mw-config',shared.settings);
          grid.classList.toggle('mw-empty',!pages.length);
          switcher.parentElement.hidden=!data.local;
          reader.setAttribute('aria-pressed',String(!shared.settings));
          switcher.setAttribute('aria-pressed',String(shared.settings));
          search.hidden=filter.hidden=shared.settings||!pages.length;
          scope.hidden=search.hidden||!data.external;
          doc.hidden=shared.settings||!pages.length;
          results.hidden=info.hidden=shared.settings;
          pane.scrollTop=scrollPositions[Number(shared.settings)];
        };
        reader.onclick=()=>configure(false);
        switcher.onclick=()=>configure(true);
        configure(shared.settings||(!returning&&data.custom&&data.available===false));
        sharedSettings(tools,data,shared,load);
        if(pages.length&&typeof wikiMap==='function'){
          const map=button(tools,'연결 지도',()=>wikiMap(pages,show));
          map.setAttribute('aria-label',map.title='전체 연결 지도');
        }
        if(data.missing?.length){
          const missing=document.createElement('details');
          const title=document.createElement('summary');
          title.textContent='색인에만 있는 문서 '+data.missing.length+'개';
          missing.append(title);
          for(const path of data.missing){
            const row=document.createElement('small');row.textContent=path;missing.append(row);
          }
          tools.append(missing);
        }
      }
      if(keep)applyFilters(true);
      else show(byId.get(selected)||byId.get(current?.id)||pages[0]);
      if(reading&&current?.id===reading)doc.scrollTop=readingTop;
      if(shared&&selected&&current&&shared.settings)q('[data-wiki-pages]').click();
    }catch(e){info.hidden=false;info.textContent=e.message}
    finally{q('[data-refresh]').disabled=false}
  }
  function applyFilters(restore=false){
    list();
    const selected=restore&&activeButton||results.firstChild;
    show(byId?.get(selected?.value));
  }
  scopeFilter.onchange=search.oninput=filter.onchange=()=>applyFilters();
  q('[data-refresh]').onclick=()=>load();
  if(shared){
    const onReturn=()=>load(undefined,true);
    window.addEventListener('focus',onReturn);
    d.addEventListener('close',()=>window.removeEventListener('focus',onReturn),{once:true});
  }
  load(shared?.selected);
}
