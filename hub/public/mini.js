'use strict';
const prefix='ach-mini:',last='ach-mini-last:'+slot;
const read=id=>JSON.parse(localStorage.getItem(prefix+id)||'null');
const ids=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length));
const label=n=>n.title||n.body?.split('\n')[0].slice(0,40)||'새 메모';
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
let note,terms=[],saved,dirty=false;
const info=text=>el('info').textContent=text;
function list(){
  el('list').replaceChildren(...ids().map(id=>new Option(label(read(id)),id)));
  el('list').value=note.id;
}
function save(patch={}){
  if(note.id&&saved&&JSON.stringify(read(note.id))!==saved){
    note={...note,id:uid(),title:'사본 · '+note.title};
    info('다른 창에서 변경되어 사본으로 보관했습니다.');
    el('title').value=note.title;
  }
  Object.assign(note,patch,{updated:Date.now()});
  try{
    const raw=JSON.stringify(note);
    localStorage.setItem(prefix+note.id,raw);
    saved=raw;
    localStorage.setItem(last,note.id);
    dirty=false;
    el('saved').textContent='저장됨';
    list();
    return true;
  }catch{
    dirty=true;
    el('saved').textContent='저장 실패';
    info('저장 공간을 확인한 뒤 내용을 복사해 주세요.');
    return false;
  }
}
function show(id){
  if(dirty&&!save())return;
  note=read(id)||{id:uid(),title:'',body:'',tone:'cream',opacity:100};
  saved=null;
  if(!read(note.id))save();
  saved=JSON.stringify(note);
  localStorage.setItem(last,note.id);
  for(const k of ['title','body','tone','opacity','alarm'])el(k).value=note[k]??'';
  el('code').hidden=true;
  el('code').value='';
  el('sync').textContent=localStorage.getItem('mini-pair:'+note.id)?'기기 연결됨':'이 기기에만 저장';
  el('unlink').hidden=!localStorage.getItem('mini-pair:'+note.id);
  el('join').textContent='다른 메모 연결';
  el('share').textContent=localStorage.getItem('mini-pair:'+note.id)?'연결 키 보기':'연결 키 만들기';
  el('detach').disabled=slot===note.id;
  el('saved').textContent='저장됨';
  list();styleNote();preview(false);renderTerms();
}
function styleNote(){
  document.documentElement.dataset.tone=note.tone;
  document.body.style.opacity=note.opacity/100;
}
for(const k of ['title','body','tone','opacity','alarm']){
  el(k).oninput=()=>{save({[k]:el(k).value});styleNote()};
}
function preview(on){
  el('body').hidden=on;
  el('preview').hidden=!on;
  el('view').textContent=on?'편집':'미리보기';
  if(!on)return;
  el('preview').replaceChildren();
  note.body.split('\n').forEach((line,i)=>{
    const task=line.match(/^\s*[-*] \[([ xX])\] ?(.*)/);
    const heading=line.match(/^(#{1,3}) (.*)/);
    const row=document.createElement(task?'label':heading?'h'+heading[1].length:'div');
    if(task){
      const box=document.createElement('input');
      box.type='checkbox';box.checked=task[1]!==' ';
      box.onchange=()=>{
        const lines=note.body.split('\n');
        lines[i]=lines[i].replace(/\[[ xX]\]/,box.checked?'[x]':'[ ]');
        el('body').value=lines.join('\n');
        save({body:el('body').value});
      };
      row.append(box);
    }
    const content=task?.[2]??heading?.[2]??line;
    for(const part of content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
      const wrap=part.startsWith('**')?2:part.startsWith('`')?1:0;
      if(wrap&&part.length>2*wrap&&part.endsWith(part.slice(0,wrap))){
        const tag=document.createElement(wrap===2?'b':'code');
        tag.textContent=part.slice(wrap,-wrap);row.append(tag);
      }else row.append(part);
    }
    if(!content)row.append(document.createElement('br'));
    el('preview').append(row);
  });
}
el('check').onclick=()=>{
  preview(false);
  const b=el('body');
  b.value+=(b.value&&!b.value.endsWith('\n')?'\n':'')+'- [ ] ';
  b.focus();b.setSelectionRange(b.value.length,b.value.length);save({body:b.value});
};
el('view').onclick=()=>preview(el('preview').hidden);
for(const [tab,section] of Object.entries({notes:'paper',jobs:'work',settings:'options'})){
  el(tab).onclick=()=>{
    for(const k of ['paper','work','options'])el(k).hidden=k!==section;
    for(const k of ['notes','jobs','settings'])el(k).setAttribute('aria-pressed',k===tab);
  };
}
el('list').onchange=e=>show(e.target.value);
el('add').onclick=()=>{show('');el('notes').click();el('title').focus()};
el('remove').onclick=()=>{
  if(!confirm('이 기기에서 메모를 삭제할까요? 연결 키도 삭제됩니다.'))return;
  localStorage.removeItem('mini-pair:'+note.id);
  localStorage.removeItem(prefix+note.id);
  localStorage.removeItem('ach-mini-open:'+note.id);
  show(ids()[0]||'');el('notes').click();
};
window.addEventListener('storage',e=>{
  if(!e.key?.startsWith(prefix)||dirty)return;
  if(e.key===prefix+note.id){
    if(!e.newValue)show(ids()[0]||'');
    else if(!['body','title'].includes(document.activeElement?.id))show(note.id);
    else info('다른 창에서 수정됨 · 계속 입력하면 사본으로 저장됩니다.');
  }else list();
});
function renderTerms(){
  const active=terms.find(t=>t.id===note.term&&t.started===note.started);
  el('link').replaceChildren(new Option('세션 연결',''),...terms.map(t=>new Option(t.title,t.id)));
  el('link').value=active?.id||'';
  el('project').textContent=active?.cwd||note.cwd||'';
  el('go').disabled=el('ai').disabled=!active;
  el('sessions').replaceChildren();
  for(const t of terms){
    const b=document.createElement('button'),name=document.createElement('span');
    name.textContent=t.title;b.append(name,t.label);
    b.onclick=()=>route('term',t.id);
    el('sessions').append(b);
  }
  if(!terms.length)el('sessions').textContent='실행 중인 세션이 없습니다.';
  const busy=terms.filter(t=>t.busy).length,alerts=terms.filter(t=>t.wait||t.unread||t.approval).length;
  el('jobs').textContent='작업 '+busy+(alerts?' · 알림 '+alerts:'');
  el('capsule').textContent='HUB · '+busy+' 진행 · '+alerts+' 알림';
}
el('link').onchange=e=>{
  const t=terms.find(t=>t.id===e.target.value);
  save({term:t?.id,cwd:t?.cwd,started:t?.started});renderTerms();
};
el('go').onclick=()=>route('term',note.term);
for(const k of ['task','event','ai','wiki','calendar','usage','gpu'])
  el(k).onclick=()=>{if(!dirty)route(k,k==='ai'?note.term:undefined)};
function receive({data}){
  if(data.error)return info(data.error);
  if(!data.sessions)return;
  const next=JSON.stringify(data.sessions);
  const before=terms;
  if(next!==JSON.stringify(terms)){terms=data.sessions;renderTerms()}
  if(slot==='home'&&!data.down)notices.update(before,data.notice);
  if(data.down)info('허브 연결 확인 중');
  else if(el('info').textContent==='허브 연결 확인 중')info('');
}
if(channel)channel.onmessage=receive;
else window.onmessage=e=>{if(e.source===parent&&e.origin===location.origin)receive(e)};
const notices=setupNotices();
show(read(slot)?slot:localStorage.getItem(last)||ids()[0]||'');
send('status');
setInterval(()=>send('status'),3000);
function setupNotices(){
  const labels={done:'작업 완료',approval:'승인 대기',error:'작업 오류'};
  let audio;
  function play(value){
    if(!value)return;
    if(invoke)return win('sound:'+value);
    try{
      audio??=new AudioContext();
      if(audio.state==='suspended')audio.resume().catch(()=>{});
      const osc=audio.createOscillator(),gain=audio.createGain();
      const at=audio.currentTime;
      osc.frequency.value={info:720,warning:510,error:330}[value];
      gain.gain.setValueAtTime(.08,at);
      gain.gain.exponentialRampToValueAtTime(.001,at+.28);
      osc.connect(gain).connect(audio.destination);osc.start(at);osc.stop(at+.3);
    }catch{info('브라우저의 소리 권한을 확인하세요.')}
  }
  for(const [kind,title] of Object.entries(labels)){
    const label=document.createElement('label'),select=document.createElement('select');
    const key='mini-sound:'+kind;
    for(const [v,name] of Object.entries({'':'무음',info:'알림',warning:'주의',error:'오류'}))
      select.add(new Option(name,v));
    select.value=localStorage.getItem(key)||'';
    select.onchange=()=>{localStorage.setItem(key,select.value);play(select.value)};
    label.append(title,select);el('sounds').append(label);
  }
  let queue=[],active,timer,ready=false;
  const target=n=>terms.find(t=>t.id===n.id&&t.stamp===n.stamp&&
    (n.kind==='approval'?t.approval:!t.busy&&!t.wait));
  function advance(){
    clearTimeout(timer);
    queue=queue.filter(target);
    active=queue.shift();
    el('notice').hidden=!active;
    window.miniAlertLayout?.(!!active);
    if(!active)return;
    const t=target(active),s=active.seconds;
    el('noticeCount').textContent=queue.length?'다음 '+queue.length+'건':'';
    el('noticeType').textContent=labels[active.kind];
    el('noticeTitle').textContent=t.title;
    const agent=({codex:'Codex',claude:'Claude',agy:'Antigravity'})[t.agent]||t.agent;
    el('noticeDetail').textContent=[agent,s>0?(s>=60?Math.floor(s/60)+'분 ':'')+s%60+'초':''].filter(Boolean).join(' · ');
    el('noticeResult').textContent=active.kind==='done'?'결과 확인':'세션 열기';
    play(localStorage.getItem('mini-sound:'+active.kind));
    timer=setTimeout(advance,5000);
  }
  el('noticeClose').onclick=advance;
  el('noticeOpen').onclick=el('noticeResult').onclick=()=>{
    if(active)route('term',active.id,active.stamp);
    advance();
  };
  return {update(previous,event){
    const byId=new Map(previous.map(t=>[t.id,t]));
    if(ready)for(const t of terms){
      const old=byId.get(t.id);
      if(t.approval&&(!old?.approval||old.stamp!==t.stamp))queue.push({id:t.id,stamp:t.stamp,kind:'approval'});
    }
    ready=true;
    if(event&&target(event))queue.push(event);
    queue=queue.filter(target);
    if((!active&&queue.length)||(active&&!target(active)))advance();
    el('noticeCount').textContent=queue.length?'다음 '+queue.length+'건':'';
  }};
}
el('unlink').onclick=()=>{
  if(!confirm('메모는 이 기기에 남고 동기화가 중지됩니다. 다른 기기의 복사본은 유지됩니다. 계속할까요?'))return;
  localStorage.removeItem('mini-pair:'+note.id);
  show(note.id);
};
function pair(id,key){
  localStorage.setItem('mini-pair:'+id,JSON.stringify(key));
  el('sync').textContent='연결 확인 중…';
}
el('share').onclick=()=>{
  if(!crypto.subtle)return info('HTTPS 또는 로컬 허브에서 연결하세요.');
  const existing=JSON.parse(localStorage.getItem('mini-pair:'+note.id)||'null');
  const key=existing?.key||uid()+uid()+uid().slice(0,16);
  if(!existing&&!confirm('이 메모의 제목과 본문을 암호화해 허브에 저장할까요?'))return;
  if(!existing)pair(note.id,{key,version:0});
  el('code').hidden=false;el('code').readOnly=true;
  el('code').value=key;el('code').select();
  el('share').textContent='연결 키 보기';
  el('unlink').hidden=false;
  el('join').textContent='다른 메모 연결';
};
el('join').onclick=()=>{
  if(!crypto.subtle)return info('HTTPS 또는 로컬 허브에서 연결하세요.');
  const field=el('code');
  if(field.hidden||field.readOnly){
    field.hidden=false;field.readOnly=false;field.value='';
    field.placeholder='연결 키 입력';field.focus();el('join').textContent='연결하기';return;
  }
  const key=field.value.trim();
  if(!/^[a-f0-9]{64}$/.test(key))return info('연결 키를 확인하세요.');
  const linked=ids().find(id=>JSON.parse(localStorage.getItem('mini-pair:'+id)||'{}').key===key);
  if(linked){show(linked);el('notes').click();return}
  pair(uid(),{key,join:true,version:0});
  field.value='';field.hidden=true;el('join').textContent='다른 메모 연결';
};
window.addEventListener('storage',e=>{
  if(e.key!=='mini-sync-result'||!e.newValue)return;
  const r=JSON.parse(e.newValue);
  if(r.join&&r.ok){show(r.id);el('notes').click()}
  if(r.join||r.id===note.id)el('sync').textContent=r.message;
});
