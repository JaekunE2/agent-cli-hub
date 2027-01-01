export const mediaPattern=/!\[([^\]\n]*)\]\(\/api\/wiki-media\?id=([a-f0-9]{64})#(image|video|file)-(25|50|75|100)-(left|center|right)\)/g;
export function marker(id,type,name,width='100',align='center'){
  return '!['+name.replace(/[\[\]\n\r<>*&`]/g,' ').slice(0,120)+'](/api/wiki-media?id='+id+'#'+type+'-'+width+'-'+align+')';
}
export async function upload(file){
  if(!file.size||file.size>16*1024*1024)throw Error('첨부 파일은 1바이트~16MB만 지원합니다.');
  const r=await actionFetch('/api/wiki-media',{method:'POST',headers:{'x-token':TOKEN},body:file});
  if(!r.ok)throw Error('첨부 실패 · 로컬 Hub 연결과 저장 공간을 확인하세요.');
  const {id,type}=await r.json();
  if(!/^[a-f0-9]{64}$/.test(id))throw Error('첨부 확인 실패');
  return marker(id,type.startsWith('image/')?'image':type.startsWith('video/')?'video':'file',file.name);
}
export function figure([,name,id,type,width,align],edit){
  const f=document.createElement('figure');
  f.className='wk-media';
  f.style.width=width+'%';
  f.style.marginInline={left:'0 auto',right:'auto 0',center:'auto'}[align];
  const url=hubAuthUrl('/api/wiki-media?id='+id);
  const a=document.createElement('a');
  a.href=url;a.download=name||'attachment';a.textContent=name||'원본 저장';
  if(type!=='file'){
    const m=document.createElement(type==='image'?'img':'video');
    m.onerror=()=>m.replaceWith('미리보기 불가 · ');
    if(type==='image'){
      m.loading='lazy';m.decoding='async';m.alt=name;
      const b=document.createElement('button');
      b.type='button';b.title=edit?'이미지 설정':'이미지 확대';b.setAttribute('aria-label',b.title);
      b.onclick=()=>edit?edit():zoom(url,name);
      b.append(m);f.append(b);
    }else{m.controls=true;m.preload='none';f.append(m)}
    m.src=url;
  }
  const c=document.createElement('figcaption');
  c.append(a);f.append(c);
  return f;
}
function zoom(url,name){
  const d=document.createElement('dialog');
  d.className='wk-zoom';
  const img=new Image();img.src=url;img.alt=name;
  d.setAttribute('aria-label','이미지 확대');
  const close=document.createElement('button');
  close.type='button';close.textContent='닫기';
  d.append(img,close);
  d.onclick=()=>d.close();d.onclose=()=>d.remove();
  document.body.append(d);d.showModal();
}
