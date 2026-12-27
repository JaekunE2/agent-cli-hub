function field(parent,label,value,apply){
  const row=document.createElement('label'),input=document.createElement('input');
  row.textContent=label;
  input.value=value;
  input.onchange=()=>{
    try{
      apply(input.value);
      value=input.value;
      document.querySelector('#bar output').textContent='변경됨 · 사본을 저장하세요.';
    }catch{
      input.value=value;
      document.querySelector('#bar output').textContent='변경 실패 · 입력값을 확인하세요.';
    }
  };
  row.append(input);
  parent.append(row);
}
export function objects(doc,list){
  for(const c of JSON.parse(doc.getControls())){
    if(c.list!==0||!['tbl','gso'].includes(c.ctrlId)||c.props.Lock)continue;
    const at=[0,c.para,c.controlIndex];
    const panel=document.createElement('fieldset');
    const title=document.createElement('legend');
    title.textContent=c.userDesc+' · '+(c.para+1)+'문단';
    panel.append(title);
    try{
      if(c.ctrlId==='tbl'){
        const {cellCount}=JSON.parse(doc.getTableDimensions(...at));
        for(let i=0;i<cellCount;i++){
          const {row,col}=JSON.parse(doc.getCellInfo(...at,i));
          const count=doc.getCellParagraphCount(...at,i);
          for(let j=0;j<count;j++){
            const cell=[...at,i,j];
            const len=doc.getCellParagraphLength(...cell);
            let old=doc.getTextInCell(...cell,0,len);
            if(Array.from(old).length!==len)continue;
            field(panel,(row+1)+'행 '+(col+1)+'열 '+(count>1?j+1+'문단':''),old,text=>{
              if(text)doc.insertTextInCell(...cell,0,text);
              if(old)doc.deleteTextInCell(...cell,Array.from(text).length,Array.from(old).length);
              old=text;
            });
          }
        }
      }else{
        const kind=c.userDesc.includes('그림')?'Picture':'Shape';
        const props=JSON.parse(doc['get'+kind+'Properties'](...at));
        for(const key of ['width','height']){
          if(!Number.isFinite(props[key]))continue;
          field(panel,key==='width'?'너비':'높이',String(props[key]),v=>{
            if(!Number.isInteger(+v)||+v<1||+v>100000)throw Error();
            doc['set'+kind+'Properties'](...at,JSON.stringify({[key]:+v}));
          });
        }
      }
    }catch{title.textContent+=' · 미리보기 전용'}
    if(panel.children.length>1)list.append(panel);
  }
}
export function compare(list){
  const changes=document.createElement('details');
  const summary=document.createElement('summary');
  changes.append(summary);
  list.prepend(changes);
  const inputs=[...list.querySelectorAll('input')];
  const initial=inputs.map(el=>el.value);
  function render(){
    changes.replaceChildren(summary);
    inputs.forEach((el,i)=>{
      if(initial[i]===el.value)return;
      const row=document.createElement('p');
      const title=el.getAttribute('aria-label')||el.closest('label')?.textContent;
      row.textContent=title+' · '+initial[i]+' → '+el.value;
      changes.append(row);
    });
    summary.textContent='변경 내역 '+(changes.childElementCount-1)+'건';
  }
  render();
  list.addEventListener('change',render);
}