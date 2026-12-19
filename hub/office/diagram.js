import mermaid from 'mermaid';
import './tools.css';
export function open(host,data,name,ready){
  host.className='work';
  host.innerHTML='<nav><button disabled>SVG 저장</button><button disabled>PNG 저장</button><button aria-label="축소">−</button><button title="기본 크기">100%</button><button aria-label="확대">＋</button><span role="status"></span></nav><div class="split"><textarea spellcheck="false" aria-label="Mermaid 코드"></textarea><div class="surface"></div></div>';
  const [svg,png,minus,reset,plus]=host.querySelectorAll('button');
  const source=host.querySelector('textarea'),view=host.querySelector('.surface'),note=host.querySelector('span');
  let zoom=100;
  function scale(delta){
    zoom=delta?Math.min(400,Math.max(25,zoom+delta)):100;
    reset.textContent=zoom+'%';
    minus.disabled=zoom===25;
    plus.disabled=zoom===400;
    if(view.firstChild)view.firstChild.style.cssText='width:'+zoom+'%;max-width:none';
  }
  minus.onclick=()=>scale(-25);
  plus.onclick=()=>scale(25);
  reset.onclick=()=>scale(0);
  source.value=new TextDecoder().decode(data);
  const {addSearch,findInText}=require('./search');
  addSearch((q,i)=>findInText(host,q,i));
  mermaid.initialize({startOnLoad:false,securityLevel:'strict',htmlLabels:false,flowchart:{htmlLabels:false},maxTextSize:50000,suppressErrorRendering:true});
  let version=0,timer;
  function save(blob,ext){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=name.replace(/\.[^.]+$/,'')+'.'+ext;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async function render(id){
    try{
      const {svg:xml}=await mermaid.render('chart'+id,source.value);
      const image=new Image();
      image.alt='다이어그램';
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
      await image.decode();
      if(id!==version)return;
      view.replaceChildren(image);
      image.style.cssText='width:'+zoom+'%;max-width:none';
      note.textContent='미리보기 갱신됨';
      svg.disabled=png.disabled=false;
      svg.onclick=()=>save(new Blob([xml],{type:'image/svg+xml'}),'svg');
      png.onclick=()=>{
        const c=document.createElement('canvas');
        const scale=Math.min(3,4096/Math.max(image.naturalWidth,image.naturalHeight));
        c.width=image.naturalWidth*scale;
        c.height=image.naturalHeight*scale;
        c.getContext('2d').drawImage(image,0,0,c.width,c.height);
        c.toBlob(blob=>blob?save(blob,'png'):note.textContent='이미지 변환 실패');
      };
    }catch{
      if(id===version){note.textContent='Mermaid 문법을 확인하세요.';view.replaceChildren()}
    }
  }
  source.oninput=()=>{
    clearTimeout(timer);
    svg.disabled=png.disabled=true;
    note.textContent='그리는 중…';
    timer=setTimeout(render,300,++version);
  };
  ready(()=>new TextEncoder().encode(source.value),'Mermaid · 코드 사본 저장');
  source.oninput();
}
