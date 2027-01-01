'use strict';
function openSharedLibrary({stage,draft,learn=false,settings=false,selected,binding,editDraft=false}={}){
  const call=(action,extra={})=>api('/api/shared-library',{method:'POST',requireOk:true,body:{action,...extra}});
  let snapshot;
  const options={
    draft,stage,call,learn,settings,selected,editDraft,cache:new Map(),
    async read(){
      const prior=snapshot;
      const update=await call('list',{since:prior?.version});
      const state=update.unchanged?{...prior,...update}:update;
      if(selected&&(state.binding!==binding||!state.recall||!state.pages.some(p=>p.id===selected)))throw Error('위키 원문이 변경되었습니다. 다시 검색하세요.');
      selected=undefined;
      snapshot=state;
      options.call=(action,extra)=>call(action,{...extra,binding:state.binding});
      if(options.binding!==state.binding)options.cache.clear();
      options.binding=state.binding;
      options.vaultRoot=state.local&&state.obsidian?state.root:null;
      options.originals=!!state.originals;
      options.importFiles=state.wikiImport&&typeof wikiImport==='function';
      options.background=!!state.jobs&&typeof wikiQueue==='function';
      options.watch=!!state.custom;
      options.external=!!state.external;
      return state;
    }
  };
  openMemoryWiki(options.read,null,options);
}
function wikiWork(mode,shared,reload,from){
  const {binding,call}=shared;
  const ingest=mode==='자료 학습',lint=mode==='지식 점검';
  let busy=false,changed=false,stop=false,queue=[],prefix='';
  let single;
  const originals=new Map();
  const batch=items=>{
    single=null;
    queue=items;
    const preview=q('[data-preview-doc]');
    preview.parentElement.hidden=!items.length;
    preview.replaceChildren(...items.map((p,i)=>new Option((i+1)+' / '+items.length+' · '+p.title,i)));
    preview.onchange=()=>{
      const doc=queue[preview.selectedIndex];
      q('input').value=doc?.title||'';
      area.value=doc?.text||'';
    };
    preview.onchange();
    area.oninput=()=>{if(queue.length)queue[preview.selectedIndex].text=area.value};
    q('input').oninput=e=>{
      if(!queue.length)return;
      const i=preview.selectedIndex;
      queue[i].title=e.target.value.trim().normalize('NFC');
      preview.options[i].text=(i+1)+' / '+items.length+' · '+queue[i].title;
    };
    status(items.length?'위 순서로 학습합니다. 같은 이름과 내용으로 학습한 문서는 건너뜁니다.':'');
  };
  const d=openDrawer({title:ingest?'자료 학습 · AI로 문서 정리':lint?'지식 점검 · 출처와 내용 확인':'위키 질문 · 문서에서 답 찾기',width:760,focus:true,beforeClose:()=>!busy,bodyHTML:`
    <div class="shared-editor" data-wiki-work>
      ${lint?'':'<p class="ums">'+(ingest?'원문을 보관하고 AI가 관련 문서를 만들거나 갱신합니다. 직접 작성한 본문은 유지됩니다.':'AI가 위키 문서를 근거로 답합니다. 결과를 검토한 뒤 저장할 수 있습니다.')+'</p>'}
      ${ingest?'<label>자료 이름<input maxlength="74" placeholder="예: 12월 배포 회의"></label><label>파일에서 불러오기 (선택)<input type="file" multiple accept=".md,.txt"></label><label hidden>원문 확인<select data-preview-doc></select></label>':''}
      ${lint?'<p>전체 문서의 출처와 연결 상태를 확인하고, AI가 상충된 주장과 보완할 내용을 찾습니다.</p>':'<label>'+(ingest?'원문':'질문')+'<textarea rows="5" placeholder="'+(ingest?'여기에 글을 붙여넣거나 위에서 파일을 선택하세요.':'예: 지난 회의에서 정한 배포 기준은 무엇인가요?')+'" maxlength="'+(ingest?64000:550)+'"></textarea></label>'}
      ${!lint&&!ingest?'<label><input type="checkbox" data-whole> 전체 위키 종합 · 질문이 비어 있으면 개요 작성</label>':''}
      ${ingest&&shared.background?'<label><input type="checkbox" data-queue-wiki> 백그라운드 학습 · 창을 닫아도 계속</label>':''}
      <label>사용할 AI<select data-wiki-agent><option value="codex">Codex</option><option value="claude">Claude</option><option value="agy">AGY</option></select></label>
      <small>자료와 관련 문서가 선택한 AI에 전송됩니다. 분량에 따라 여러 번 호출할 수 있습니다.</small>
      <p role="status"></p><div data-report></div>
    </div>`,footerHTML:'<button data-drw-close>닫기</button><button data-stop-wiki hidden>중단</button><button class="primary" data-run-wiki>'+(ingest?'학습 시작':lint?'점검 시작':'질문 보내기')+'</button>'});
  const q=s=>d.querySelector(s),run=q('[data-run-wiki]'),out=q('[data-report]'),area=q('textarea');
  const status=s=>q('[role=status]').textContent=prefix+s;
  const cancel=q('[data-stop-wiki]');
  cancel.onclick=()=>{stop=true;cancel.disabled=true;status('현재 요청이 끝나면 중단합니다…')};
  const check=()=>{if(stop)throw Error('중단했습니다. 이미 보관된 원문은 유지됩니다.')};
  if(ingest){
    q('input').value=from?.id?.slice(4,-3)||shared.draft?.title||'';
    area.value=from?.text||shared.draft?.text||'';
    if(Array.isArray(from))batch(from);
    const picker=q('[type=file]');
    if(shared.importFiles){
      picker.accept+=',.html,.htm,.pdf,.png,.jpg,.jpeg,.webp';
      const hint=document.createElement('small');
      hint.textContent='이미지와 스캔 PDF는 허브 PC에서 문자 인식합니다. 추출한 글을 확인한 뒤 학습하세요.';
      picker.parentElement.after(hint);
    }
    if(shared.originals&&shared.importFiles){
      const box=document.createElement('div');
      box.innerHTML='<label hidden><input type="checkbox" data-archive> PDF·이미지 원본도 공용 위키에 보관</label><details><summary tabindex="0">웹 주소에서 가져오기</summary><label>공개 HTTPS 주소<input type="url" placeholder="https://…"></label><button type="button" data-clip>본문 가져오기</button></details>';
      picker.parentElement.after(box);
      const clip=q('[data-clip]');
      clip.onclick=async()=>{
        if(busy||picker.disabled)return;
        const url=q('[type=url]').value.trim();
        if(!url)return status('공개 HTTPS 주소를 입력하세요.');
        clip.disabled=run.disabled=picker.disabled=true;
        try{
          status('웹 문서를 가져오고 있습니다…');
          const r=await call('clip',{url});
          const text=r.type==='text/html'?wikiArticle(r.body,r.url):'출처: '+r.url+'\n\n'+r.body;
          if(new TextEncoder().encode(text).length>65536)throw Error('64KiB가 넘는 문서입니다. 필요한 부분만 붙여넣어 주세요.');
          batch([]);
          q('[data-archive]').parentElement.hidden=true;
          q('input').value=(new URL(r.url).hostname+' '+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')).slice(0,74);
          area.value=text;status('출처와 본문을 확인한 뒤 학습하세요.');
        }catch(e){status(e.message)}
        finally{clip.disabled=run.disabled=picker.disabled=false}
      };
    }
    picker.onchange=async e=>{
      const files=[...e.target.files];
      if(!files.length)return;
      run.disabled=picker.disabled=true;
      try{
        const docs=[];
        for(const file of files){
          if(!/\.(md|txt|html?|pdf|png|jpe?g|webp)$/i.test(file.name))throw Error('지원하지 않는 자료 형식입니다.');
          const title=file.name.replace(/\.[^.]+$/,'').normalize('NFC').trim();
          const text=shared.importFiles?await wikiImport(file,call,status):await file.text();
          if(new TextEncoder().encode(text).length>65536)throw Error('추출한 글을 64KiB 이하로 나눠 주세요.');
          if(!text.trim()||!title||title.length>74||docs.some(p=>p.title.toLowerCase()===title.toLowerCase()))throw Error('빈 문서나 중복·긴 이름을 확인하세요. '+file.name);
          docs.push({title,text,file:/\.(pdf|png|jpe?g|webp)$/i.test(file.name)?file:null});
        }
        const archive=q('[data-archive]');
        if(archive){archive.checked=false;archive.parentElement.hidden=!docs.some(d=>d.file)}
        if(docs.length>1)batch(docs);
        else{batch([]);single=docs[0].file;area.value=docs[0].text;q('input').value=docs[0].title;status('추출한 원문을 확인한 뒤 학습하세요.')}
      }catch(err){status(err.message)}
      finally{run.disabled=picker.disabled=false;picker.value=''}
    };
  }
  run.onclick=async()=>{
    if(busy)return;
    const whole=!!q('[data-whole]')?.checked;
    const input=whole&&!area.value.trim()?'전체 위키 개요와 주요 결론, 서로 충돌하는 근거, 미해결 질문을 정리하세요.':area?.value||'',agent=q('[data-wiki-agent]').value;
    if(!lint&&!input.trim())return status('내용을 입력하세요.');
    stop=cancel.hidden=cancel.disabled=false;
    busy=run.disabled=true;
    const fields=d.querySelectorAll('input,select,textarea');
    for(const f of fields)f.disabled=true;
    const title=ingest?q('input').value.trim():'';
    out.replaceChildren();
    try{
      status('위키를 읽고 있습니다…');
      const state=await call('list');
      if(state.binding!==binding||state.external)throw Error('보관함이 변경됐습니다. 위키를 다시 열어 주세요.');
      const warnings=new Set();
      if(shared.agent!==agent){shared.cache.clear();shared.agent=agent}
      let calls=0;
      const session={whole,pages:state.pages,schema:state.schema,cache:shared.cache,
        confirmCost:n=>confirmHubMessage('본문 검토에 AI 호출 '+n+'회와 추가 종합 요청이 필요합니다. 계속할까요?'),
        call:async(action,b)=>{
          check();
          if(action==='compile')cancel.hidden=true;
          const original=action==='save'&&b.category==='raw'&&originals.get(b.title);
          if(original)b={...b,...await wikiUpload(original,call,check,status)};
          const result=await call(action,{...b,binding:state.binding});
          if(result.warning)warnings.add(result.warning);
          return result;
        },
        ask:async(prompt,data)=>{
          check();calls++;
          const reply=await wikiModel(agent,prompt,data);
          check();return reply;
        },status};
      if(ingest){
        if(!state.compile)throw Error('허브 서버를 업데이트한 뒤 다시 시도하세요.');
        if(!title||title.length>74)throw Error('자료 이름은 1~74자로 입력하세요.');
        const docs=queue.length?queue:[{title:title.normalize('NFC'),text:input,file:single}];
        originals.clear();
        if(q('[data-archive]')?.checked)for(const doc of docs)if(doc.file){
          if(state.pages.some(p=>p.id==='raw/'+doc.title+'.md'))
            throw Error('같은 이름의 원문이 있습니다. 새 원본을 보관하려면 다른 자료 이름을 입력하세요.');
          originals.set(doc.title,doc.file);
        }
        if(docs.some(d=>!d.title||d.title.length>74||!d.text.trim())||new Set(docs.map(d=>d.title.toLowerCase())).size!==docs.length)
          throw Error('빈 원문이나 중복된 이름을 확인하세요.');
        if(q('[data-queue-wiki]')?.checked){
          const selected=await wikiEnqueue(session,docs,agent,check);
          changed=true;
          await reload(selected);
          d.close(true);
          return;
        }
        const updated=new Set();
        let skipped=0;
        for(const [i,doc] of docs.entries()){
          check();
          prefix=queue.length?(i+1)+'/'+docs.length+' '+doc.title+' · ':'';
          if(i){
            const latest=await call('list');
            if(latest.binding!==binding)throw Error('보관함이 변경되었습니다.');
            session.pages=latest.pages;
          }
          cancel.hidden=false;
          const prior=session.pages.find(p=>p.id==='raw/'+doc.title+'.md');
          if(queue.length&&prior&&!prior.needsLearning&&prior.text===doc.text.replace(/\r\n/g,'\n')&&
            session.pages.some(p=>p.id==='concepts/자료 · '+doc.title+'.md'&&p.text.includes('<!-- wiki-source:'))){
            skipped++;continue;
          }
          for(const id of await wikiIngest(session,doc.title,doc.text))updated.add(id);
        }
        const ids=[...updated];
        prefix='';
        changed=true;
        cancel.hidden=true;
        status('위키 목록을 갱신하고 있습니다…');
        await reload(ids[0]);
        status('학습 완료 · 지식 문서 '+ids.length+'개 · AI '+calls+'회'+(skipped?' · 원문 '+skipped+'개 건너뜀':''));
        out.textContent=[...warnings,...ids].join(' · ');
      }else{
        const result=await wikiResearch(session,input,lint);
        cancel.hidden=true;
        const logged=state.compile&&await call('activity',{kind:lint?'lint':'query',count:result.sources.length}).catch(()=>null);
        status('검토한 문서 '+result.sources.length+'개 · AI '+calls+'회 · 인용 '+result.citations.length+'개'+
          (!logged?.ok?' · 기록 미저장':'')+(result.skipped?' · 확인할 수 없는 링크 '+result.skipped+'개 제외':'')+
          (!result.citations.length?' · 인용 근거가 없어 저장할 수 없습니다.':''));
        const byId=new Map(result.sources.map(p=>[p.id,p]));
        sharedReader(out,{text:result.text,out:[...byId.keys()]},byId,p=>{d.close(true);reload(p.id)});
        const links=document.createElement('div');links.className='mw-links';
        for(const p of result.citations){
          const b=document.createElement('button');b.textContent=p.title;b.title=p.id;
          b.onclick=()=>{d.close(true);reload(p.id)};links.append(b);
        }
        if(result.citations.length){
          const evidence=document.createElement('details'),label=document.createElement('summary');
          label.textContent='인용된 문서 '+result.citations.length+'개 열기';
          evidence.append(label,links);out.append(evidence);
        }
        if(!result.citations.length)return;
        const save=document.createElement('button');save.textContent='결과를 위키에 저장';
        save.onclick=()=>sharedEditor(session.call,async id=>{d.close(true);await reload(id)},null,{category:'queries',title:(input||'지식 점검 '+new Date().toISOString().slice(0,10)).replace(/[^\p{L}\d _-]/gu,' ').trim().slice(0,80),
          text:'# '+(input||mode)+'\n\n'+result.text+'\n\n출처: '+result.citations.map(p=>wikiLink(p.id)).join(' · ')});
        if(!lint&&typeof wikiProof==='function'){
          const verify=document.createElement('button');
          verify.textContent='근거 대조 · AI';
          verify.onclick=async()=>{
            if(busy)return;
            busy=verify.disabled=save.disabled=run.disabled=true;
            cancel.hidden=false;stop=cancel.disabled=false;
            for(const f of fields)f.disabled=true;
            try{
              const rows=await wikiProof(result,session.ask,status,n=>confirmHubMessage('근거 대조에 AI 호출 '+n+'회가 필요합니다. 계속할까요?'));
              wikiProofView(out,rows);
              status('대조 완료 · '+rows.length+'개 문단 · AI '+calls+'회');
              verify.remove();
            }catch(e){status(e.message)}
            finally{
              busy=verify.disabled=save.disabled=run.disabled=false;
              cancel.hidden=true;
              for(const f of fields)f.disabled=false;
            }
          };
          out.append(verify);
        }
        out.append(save);
      }
    }catch(e){status(e.message);if(ingest)await reload()}
    finally{cancel.hidden=true;busy=false;run.disabled=changed;for(const f of fields)f.disabled=changed}
  };
}
function sharedSettings(host,data,shared,reload){
  const storageOpen=host.querySelector('.mw-settings details')?.open;
  const focused=host.contains(document.activeElement)&&document.activeElement.getAttributeNames().find(k=>k.startsWith('data-'));
  host.replaceChildren();
  const add=(label,fn,hint)=>{
    const row=document.createElement('div');
    row.className='mw-choice';
    host.append(row);
    const b=document.createElement('button');
    b.className=label==='자료 학습'?'primary':'btn-sm';b.textContent=label;b.onclick=fn;row.append(b);
    if(hint){
      b.title=hint;
      b.setAttribute('aria-description',hint);
      const note=document.createElement('small');
      note.textContent=hint;row.append(note);
    }
  };
  const offline=data.custom&&data.available===false;
  if(!data.external&&!offline){
    if(shared.learn){
      shared.learn=false;
      queueMicrotask(()=>{if(host.isConnected)wikiWork('자료 학습',shared,reload)});
    }
    add('자료 학습',()=>wikiWork('자료 학습',shared,reload),'파일이나 글을 넣으면 AI가 주제별 문서로 정리합니다.');
    add('새 문서',()=>sharedEditor(shared.call,reload,null,{},data.pages),'직접 작성한 내용을 이 허브의 사용자와 공유합니다.');
    if(data.pages.length){
      add('위키 질문',()=>wikiWork('위키 질문',shared,reload),'저장된 문서에서 답과 근거를 찾습니다.');
      add('지식 점검',()=>wikiWork('지식 점검',shared,reload),'누락된 출처와 서로 다른 주장을 확인합니다.');
    }
    const pending=data.pages.filter(p=>p.needsLearning&&/^raw\/[^/]{1,74}\.md$/.test(p.id));
    if(pending.length)add('변경 원문 '+pending.length+'개 재학습',()=>wikiWork('자료 학습',shared,reload,
      pending.map(p=>({title:p.id.slice(4,-3),text:p.text}))));
  }
  if(shared.draft?.text){
    const edit=()=>sharedEditor(shared.call,reload,null,{category:'raw',...shared.draft},data.pages);
    if(!data.external&&!offline)add('현재 내용 공유',edit);
    if(shared.editDraft){
      shared.editDraft=false;
      if(!data.local||data.external||offline)toast('현재 공용 위키에 저장할 수 없습니다.');
      else queueMicrotask(()=>{if(host.isConnected)edit()});
    }
  }
  if(data.external){
    const label=document.createElement('span');
    label.textContent=data.available?'기존 LLM 위키 · 읽기 전용':'위키 검사 실패 · 폴더와 문서 형식을 확인하세요.';
    host.append(label);
  }
  const location=offline?'연결 끊김':data.obsidian?'Obsidian · Hub Wiki':data.custom?'외부 폴더':'허브 기본 저장소';
  if(shared.background&&data.jobs?.length)wikiQueue(host,shared.call,data.jobs,reload);
  if(!data.local){
    if(data.custom!==undefined)host.append(location);
    return;
  }
  const tools=document.createElement('section');
  tools.className='mw-settings';
  tools.innerHTML=`<h2>문서 저장 위치</h2>
    <p></p>
    <details><summary>저장소 변경 및 외부 위키 연결</summary>
    <small>Obsidian 없이도 허브에 저장됩니다. 보관함을 연결하면 그 안의 Hub Wiki 폴더로 전환합니다. 기존 문서는 이동하지 않습니다.</small>
    <button data-discover>Obsidian 보관함 찾기</button><div data-vaults role="status"></div>
    <button data-bind>보관함 선택</button><button data-default>허브 기본 저장소로 전환</button>
    <button data-inspect>외부 위키 검사 · 읽기 전용</button>
    </details>
    <h2>AI가 문서를 사용하는 방법</h2>
    <label><input type="checkbox" data-recall> 작업할 때 관련 문서 자동 참조</label>
    <small>켜면 작업과 관련된 공용 문서의 일부를 CLI와 프로젝트의 AI에 보냅니다.</small>
    <label>새 대화를 위키에 정리할 AI <select data-default-agent><option value="">끔</option><option value="codex">Codex</option><option value="claude">Claude</option><option value="agy">AGY</option></select></label>
    <label><input type="checkbox" data-default-include-req> 내가 입력한 요청도 함께 저장</label>
    <small>프로젝트에 별도 설정이 없으면 새 대화의 결정 사항과 해결 방법 등을 공용 위키에 자동으로 정리합니다.</small>`;
  host.append(tools);
  if(data.external)tools.querySelector('h2').textContent='외부 위키 · 읽기 전용';
  if(data.external===undefined){
    tools.querySelector('[data-discover]').hidden=tools.querySelector('[data-inspect]').hidden=true;
    const note=document.createElement('small');
    note.textContent='보관함 자동 검색과 외부 위키 검사는 허브 서버 업데이트 후 사용할 수 있습니다.';
    tools.querySelector('details').append(note);
  }
  tools.querySelector('details').open=!!offline||!!storageOpen;
  tools.querySelector('p').textContent=location+' · '+data.root;
  const recall=tools.querySelector('[data-recall]');
  recall.checked=data.recall;
  const defaultAgent=tools.querySelector('[data-default-agent]');
  const defaultReq=tools.querySelector('[data-default-include-req]');
  defaultAgent.value=data.defaultAgent||'';
  defaultReq.checked=!!data.defaultIncludeRequests;
  if(focused)tools.querySelector('['+focused+']')?.focus({preventScroll:true});
  defaultAgent.disabled=!!data.external;
  defaultReq.disabled=!!data.external||!defaultAgent.value;
  async function saveAutoLearning(){
    const agent=defaultAgent.value;
    const includeRequests=!!agent&&defaultReq.checked;
    defaultReq.disabled=!agent;
    if(!agent)defaultReq.checked=false;
    try{
      await shared.call('auto-learning',{agent,includeRequests});
      return reload();
    }catch(e){
      toast(e.message);
      defaultAgent.value=data.defaultAgent||'';
      defaultReq.checked=!!data.defaultIncludeRequests;
      defaultReq.disabled=!!data.external||!defaultAgent.value;
    }
  }
  defaultAgent.onchange=saveAutoLearning;
  defaultReq.onchange=saveAutoLearning;
  async function change(action,extra,question){
    try{
      if(await confirmHubMessage(question)){
        await shared.call(action,extra);
        return reload();
      }
    }catch(e){toast(e.message)}
    recall.checked=data.recall;
  }
  recall.onchange=()=>change('recall',{enabled:recall.checked},recall.checked?'공용 문서를 이 Hub의 AI 작업에 자동으로 인용할까요?':'공용 문서 자동 참조를 끌까요?');
  const bind=parent=>change('bind',{parent},(parent?'이 보관함의 Hub Wiki 폴더를 허브 사용자와 공유할까요?':'허브 기본 저장소로 돌아갈까요?')+' 자동 참조가 꺼지고 원본은 유지됩니다.\n'+(parent||'기본 폴더'));
  host.querySelector('[data-inspect]').onclick=()=>openFolderPickerDialog('',parent=>
    change('inspect',{parent},'이 Hub의 사용자에게 concepts, entities, comparisons, queries 문서를 읽기 전용으로 공유할까요? AI 자동 참조는 꺼집니다.\n'+parent));
  tools.querySelector('[data-discover]').onclick=async e=>{
    const button=e.currentTarget, list=tools.querySelector('[data-vaults]');
    button.disabled=true;
    list.textContent='보관함을 찾고 있습니다…';
    try{
      const {vaults}=await shared.call('vaults');
      list.textContent=vaults.length?'':'사용 가능한 보관함이 없습니다. 폴더를 직접 선택하세요.';
      for(const path of vaults){
        const b=document.createElement('button');
        b.className='btn-sm';b.textContent=path;b.style.cssText='white-space:normal;overflow-wrap:anywhere;height:auto';
        b.onclick=()=>bind(path);
        list.append(b);
      }
    }catch(e){list.textContent=e.message}
    finally{button.disabled=false}
  };
  tools.querySelector('[data-bind]').onclick=()=>openFolderPickerDialog('',bind);
  tools.querySelector('[data-default]').hidden=!data.custom;
  tools.querySelector('[data-default]').onclick=()=>bind(null);
}
