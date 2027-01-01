'use strict';
const el=id=>document.getElementById(id);
const embedded=parent!==window;
const invoke=!embedded&&window.__TAURI_INTERNALS__?.invoke;
const slot=location.hash.slice(1)||'home';
const channel=embedded?null:new BroadcastChannel('ach-mini');
const send=(action,term,stamp)=> {
  const data={action,term,stamp,id:el('list').value};
  if(embedded)parent.postMessage(data,location.origin);
  else channel.postMessage(data);
};
function win(action){
  return invoke?.('window_action',{action})?.catch(()=>{el('info').textContent='런처에서 창을 열 수 없습니다.'});
}
function route(action,term,stamp){
  send(action,term,stamp);
  if(invoke)win('restore');
}
el('main').onclick=()=>route('open');
el('close').onclick=()=>{
  if(embedded)return send('close');
  localStorage.removeItem('ach-mini-open:'+slot);
  if(invoke)win('dismiss');
  else window.close();
};
if(invoke){
  document.body.classList.add('desktop');
  const key='ach-mini-layout:'+slot;
  const prefs=JSON.parse(localStorage.getItem(key)||'{}');
  const save=()=>localStorage.setItem(key,JSON.stringify(prefs));
  localStorage.setItem('ach-mini-open:'+slot,'1');
  let hover=false,timer;
  let alerting=false;
  window.miniAlertLayout=show=>{
    if(!prefs.fold&&!hover&&!alerting)return;
    clearTimeout(timer);
    alerting=show;
    hover=false;
    if(!show){layout(true);return}
    document.body.classList.remove('folded');
    document.body.classList.add('alerting');
    el('capsule').hidden=true;
    win('layout:'+['alert',+!prefs.loose,'','',prefs.x,prefs.y].join(','));
  };
  function layout(fold){
    if(alerting)return;
    document.body.classList.remove('alerting');
    prefs.fold=fold;
    save();
    document.body.classList.toggle('folded',fold);
    el('capsule').hidden=!fold;
    el('pin').setAttribute('aria-pressed',!prefs.loose);
    win('layout:'+ [fold?'fold':hover?'peek':'full',+!prefs.loose,prefs.w,prefs.h,prefs.x,prefs.y].join(','));
  }
  window.miniMoved=(x,y)=>{if(!alerting&&!prefs.fold&&!hover){prefs.x=x;prefs.y=y;save()}};
  window.onresize=()=>{
    if(!prefs.fold&&innerWidth>=300&&innerHeight>=330){
      prefs.w=innerWidth;prefs.h=innerHeight;save();
    }
  };
  el('drag').onmousedown=e=>{if(!e.button)win('drag')};
  el('pin').onclick=()=>{prefs.loose=!prefs.loose;layout(false)};
  el('auto').checked=!!prefs.auto;
  el('auto').onchange=e=>{prefs.auto=e.target.checked;save()};
  const collapse=()=>{hover=false;layout(true)};
  el('fold').onclick=collapse;
  el('capsule').onclick=()=>route('open');
  el('capsule').onpointerenter=()=>{timer=setTimeout(()=>{hover=true;layout(false)},300)};
  el('capsule').onkeydown=e=>{if(e.key==='ArrowDown'){layout(false);el('notes').focus()}};
  el('capsule').onpointerleave=()=>clearTimeout(timer);
  document.onpointerdown=()=>{hover=false};
  document.documentElement.onpointerleave=()=>{if(hover)collapse()};
  window.onblur=()=>{if(prefs.auto)collapse()};
  el('detach').onclick=()=>win('note:'+el('list').value);
  layout(!!prefs.fold);
}
document.onkeydown=e=>{
  if(e.key==='Escape'||(e.ctrlKey&&e.key==='w')){
    e.preventDefault();
    if(!el('notice').hidden)el('noticeClose').click();
    else if(invoke)el('fold').click();else el('close').click();
  }
};
