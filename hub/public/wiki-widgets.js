function el(tag,text=''){
  const n=document.createElement(tag);n.textContent=text;return n;
}
function button(text,click){
  const b=el('button',text);b.type='button';b.className='ghost btn-sm';b.onclick=click;return b;
}
export function widget(line,root){
  // Stored block names must stay outside the UI translator's string literals.
  const m=line.match(/^::((?<toggle>토글)|안내|(?<card>카드)|(?<columns>단)|(?<chart>차트)|(?<tabs>탭)|(?<toc>목차)|(?<formula>수식)|(?<link>연결))(?: (?<body>.*))?$/);
  if(!m)return;
  const {toggle,card,columns,chart,tabs,toc,formula,link,body=''}=m.groups;
  const parts=body.split(/\s*\|\s*/);
  const box=el(toggle?'details':'div');
  box.className='wk-widget';box.dataset.kind=m[1];
  if(toc){
    for(const h of root.querySelectorAll('h1,h2,h3,h4,h5,h6')){
      box.append(button(h.textContent,()=>{
        h.tabIndex=-1;h.focus({preventScroll:true});h.scrollIntoView({block:'start'});
      }));
    }
    if(!box.children.length)box.textContent='제목을 추가하면 목차가 표시됩니다.';
  }else if(formula){
    const part=(tag,value)=>{
      const n=document.createElementNS('http://www.w3.org/1998/Math/MathML',tag);
      if(value)n.textContent=value;
      return n;
    };
    const math=part('math');
    for(const [token,op,group,single] of body.matchAll(/([_^])(?:\{([^{}]+)\}|([a-zA-Z0-9]))|\d+(?:\.\d+)?|./gu)){
      const value=group||single;
      if(op&&value&&math.lastChild){
        const script=part(op==='^'?'msup':'msub');
        script.append(math.lastChild,part('mtext',value));
        math.append(script);
      }else math.append(part(/^\d/.test(token)?'mn':/[a-zA-Z]/.test(token)?'mi':'mo',token));
    }
    box.append(math);
  }else if(link){
    const [kind,id,label]=parts;
    if(!['term','projects','artifacts','vault'].includes(kind)||!id||!label)return;
    box.append(button('↗ '+label,async()=>{
      if(root.beforeWikiNavigate&&await root.beforeWikiNavigate()===false)return;
      if(kind==='vault')return select({kind,tab:'skills'});
      select({kind:kind==='artifacts'?'term':kind,id},kind==='artifacts'?'files':undefined);
    }));
  }else if(tabs){
    const p=el('p');
    for(let i=0;i<parts.length;i+=2){
      const b=button(parts[i],()=>{
        for(const t of box.querySelectorAll('button'))t.setAttribute('aria-pressed',String(t===b));
        p.textContent=parts[i+1]||'';
      });
      if(i)b.setAttribute('aria-pressed','false');
      box.append(b);if(!i)b.click();
    }
    box.append(p);
  }else if(columns){
    for(const t of parts)box.append(el('div',t));
  }else if(chart){
    for(const t of parts){
      const v=Number(t.split(/\s+/).at(-1));
      const bar=el('meter');bar.max=100;bar.value=Number.isFinite(v)?v:0;
      bar.setAttribute('aria-label',t);box.append(el('span',t),bar);
    }
  }else if(toggle||card){
    box.append(el(toggle?'summary':'strong',parts.shift()),el('div',parts.join(' | ')));
  }else box.textContent=body;
  return box;
}
