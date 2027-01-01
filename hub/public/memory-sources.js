'use strict';
function memorySource(host,src,ctx){
  const {args,view,d,request,list,status}=ctx;
  const kind={note:'기억',chat:'대화',meeting:'회의록',wiki:'공용 위키',artifact:'산출물',transcript:'녹취'}[src.type];
  if(src.type==='transcript')watchTranscript(ctx,src);
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='btn-sm';
  btn.dataset.memorySource=src.type;
  btn.style.cssText='min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;height:auto';
  const stamp=src.at?new Date(src.at).toLocaleString():'';
  const label=memoryLabel(src.kind);
  btn.textContent=[kind,label!=='기록'?label:'',src.date,src.time||stamp,src.line?'#'+src.line:'',src.version?.slice(0,10)].filter(Boolean).join(' · ');
  btn.onclick=async()=>{
    btn.disabled=true;
    try{
      const fresh=await request({...args,sourceKey:src.key});
      if(!d.isConnected||!btn.isConnected)return;
      if(!fresh.source){
        if(d.transcripts)return d.transcripts.clear();
        list.replaceChildren();status.textContent='자료가 변경되었거나 접근할 수 없습니다. 다시 검색하세요.';return
      }
      const source=fresh.source;
      if(src.type==='transcript')return showMemoryTranscript(ctx,source,btn.textContent);
      if(src.type==='wiki')return openSharedLibrary({selected:src.id,binding:source.binding});
      if(src.type==='artifact'){
        await openArtifact(source.session,source,artUrl(source.session,source.path),null);
        if(source.time)memorySeek(source);
        return;
      }
      if(src.type==='chat'){
        if(($('textarea',view).value||$('[data-next]',view).value)&&!await confirmHubMessage('대화로 이동하면 작성 중인 기억 초안이 닫힙니다. 이동할까요?'))return;
        d.close();
        view.close();
        const structured=src.session.startsWith('chat-');
        return select({kind:structured?'structured':'recent',id:src.session,at:src.index,q:args.query,fromSearch:true},'chat');
      }
      const detail=openDrawer({title:kind+' · '+stamp,width:560,focus:true,
        bodyHTML:'<article style="overflow-wrap:anywhere"><strong></strong><p style="white-space:pre-wrap"></p></article>'});
      $('strong',detail).textContent=[source.title,source.agent,source.id].filter(Boolean).join(' · ');
      $('p',detail).textContent=fresh.text;
    }catch(e){list.replaceChildren();status.textContent=e.message}
    finally{btn.disabled=false}
  };
  host.append(btn);
}
function watchTranscript({view,d,args,list,status,request},src){
  if(d.transcripts){d.transcripts.ids.add(src.id);return}
  const ids=new Set([src.id]);
  let timer;
  const clear=()=>{
    clearTimeout(timer);
    d.transcripts.detail?.close();
    ids.clear();
    list.replaceChildren();
    status.textContent='자료가 변경되었거나 접근할 수 없습니다. 다시 검색하세요.';
    return view.transcripts?.load();
  };
  d.transcripts={ids,clear};
  async function verify(){
    if(!d.isConnected||!list.childElementCount)return;
    try{
      const data=await request({action:'transcript-link',op:'list',sessionId:args.sessionId,group:args.group,projectId:src.project});
      if(!d.isConnected||!ids.size)return;
      if(!data.available||[...ids].some(id=>!data.links.some(r=>r.id===id)))return clear();
      timer=setTimeout(verify,1200);
    }catch{clear()}
  }
  timer=setTimeout(verify,1200);
  d.addEventListener('close',()=>{clearTimeout(timer);d.transcripts.detail?.close()},{once:true});
}
function showMemoryTranscript({view,d},src,title){
  const detail=openDrawer({title,width:560,focus:true,
    bodyHTML:'<article data-transcript-context class="ops-stack" style="overflow-wrap:anywhere"><button class="btn-sm" data-transcript-remove>연결 해제</button></article>'});
  d.transcripts.detail=detail;
  const box=$('[data-transcript-context]',detail),btn=$('[data-transcript-remove]',box);
  detail.addEventListener('close',()=>{box.replaceChildren();d.transcripts.detail=null},{once:true});
  for(const row of src.binding){
    const p=document.createElement(row.line===src.line?'mark':'p');
    p.dataset.transcriptLine=row.line;
    p.textContent='#'+row.line+' · '+row.text;
    box.insertBefore(p,btn);
  }
  $('mark',box)?.scrollIntoView({block:'center'});
  btn.hidden=!view.transcripts;
  btn.onclick=()=>view.transcripts.remove(src.id,src.session,src.project,d.transcripts.clear);
}
function memorySeek({path,time}){
  const d=document.querySelector('dialog.artifact-preview[open]');
  if(!d||$('#avTitle',d)?.dataset.apath!==path)return;
  const nodes=document.createTreeWalker($('#avBody',d),NodeFilter.SHOW_TEXT);
  while(nodes.nextNode()){
    const node=nodes.currentNode,i=node.data.indexOf(time);
    if(i<0||!node.parentElement?.getClientRects().length)continue;
    const span=document.createElement('mark'),r=document.createRange();
    r.setStart(node,i);
    r.setEnd(node,i+time.length);
    r.surroundContents(span);
    span.scrollIntoView({block:'center'});
    break;
  }
}
