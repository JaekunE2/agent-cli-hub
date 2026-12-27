import {parse} from 'yaml';

function element(node,level=0){
  if(level>60)throw Error();
  const fields=Object.fromEntries(Array.from(node.attributes,a=>['@'+a.name,a.value]));
  if(!node.children.length&&!node.attributes.length)return node.textContent;
  fields['내용']=Array.from(node.childNodes).filter(n=>n.nodeType===1||n.textContent.trim())
    .map(n=>n.nodeType===1?{[n.nodeName]:element(n,level+1)}:n.textContent);
  return fields;
}
const join=v=>Array.isArray(v)?v.join(''):String(v??'');
export function parseData(text,ext){
  if(ext==='xml'){
    if(/<!DOCTYPE/i.test(text))throw Error('DTD 포함 문서는 지원하지 않습니다.');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('XML 태그를 확인하세요.');
    return {[doc.documentElement.nodeName]:element(doc.documentElement)};
  }
  if(/ya?ml/.test(ext))return parse(text,{schema:'core',maxAliasCount:0});
  if(ext==='jsonl')return text.split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l));
  const obj=JSON.parse(text);
  if(ext!=='ipynb')return obj;
  if(!Array.isArray(obj?.cells))throw Error('노트북의 cells 배열을 확인하세요.');
  return obj.cells.map(c=>({
    [c.cell_type]:join(c.source),
    출력:(c.outputs||[]).map(o=>join(o.text??o.data?.['text/plain']??o.evalue??'비텍스트 출력'))
  }));
}

export function tree(view,value){
  let left=1200;
  function branch(parent,k,v,level){
    if(--left<0||level>30)return;
    if(v===null||typeof v!=='object'){
      const line=document.createElement('div');
      line.textContent=k+' · '+String(v).slice(0,5000);
      parent.append(line);
      return;
    }
    const group=document.createElement('details'),title=document.createElement('summary');
    const keys=Object.keys(v);
    title.textContent=k+' ('+keys.length+')';
    group.open=level<2;
    group.append(title);
    parent.append(group);
    for(const key of keys){
      if(left<=0)break;
      branch(group,key,v[key],level+1);
    }
  }
  view.replaceChildren();
  branch(view,'문서',value,0);
  if(left<=0)view.append('미리보기는 최대 1,200개 항목까지 표시합니다.');
}
