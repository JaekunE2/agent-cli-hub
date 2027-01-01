import {safeHTML} from './wiki-tools.js';
import {mediaPattern,figure} from './wiki-media.js';
import {widget} from './wiki-widgets.js';
loadWikiStyle();
export function tasks(body,html=false){
  const list=[];
  let fence='';
  const lines=html?/<(?:li|p|div)\b[^>]*>\s*([^<]*)/gi:/^([^\n]*)/gm;
  for(const m of body.matchAll(lines)){
    const line=m[1];
    if(!html){
      const block=/^\s*(`{3,}|~{3,})/.exec(line);
      if(block){
        if(!fence)fence=block[1];
        else if(block[1].startsWith(fence))fence='';
        continue;
      }
      if(fence)continue;
    }
    const match=/^(\s*(?:[-*+]\s+)?)\[([ xX])\](?=\s|$)/.exec(line);
    if(!match)continue;
    const start=m.index+m[0].length-line.length;
    const at=start+match[1].length+1;
    list.push({start,at,checked:match[2]!==' ',label:line.slice(match[0].length).trim()||'할 일'});
  }
  return list;
}

export function checkbox(task,onChange){
  const input=document.createElement('input');
  input.type='checkbox';input.className='wk-check';
  input.setAttribute('aria-label',task.label);
  input.checked=task.checked;input.disabled=!onChange;
  input.onchange=async()=>{
    const checked=input.checked;
    try{
      if(await onChange(checked)===false)input.checked=!checked;
    }catch(e){input.checked=!checked;toast(e.message,5000,'danger')}
  };
  return input;
}

export function render(root,body,html,toggle){
  const list=tasks(body,html);
  let prefix='WIKITASK';
  while(body.includes(prefix))prefix+='Z';
  const parts=[];
  let from=0;
  for(const {at} of list){
    parts.push(body.slice(from,at-1),prefix+at+'END');
    from=at+2;
  }
  const text=parts.join('')+body.slice(from);
  if(html)root.replaceChildren(safeHTML(text));
  else root.innerHTML=md(text);
  if(list.length){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[],byOffset=new Map(list.map(t=>[t.at,t]));
    while(walker.nextNode())if(walker.currentNode.data.includes(prefix))nodes.push(walker.currentNode);
    const re=new RegExp(prefix+'(\\d+)END','g');
    for(const node of nodes){
      const chunks=[];let end=0;
      for(const m of node.data.matchAll(re)){
        const task=byOffset.get(Number(m[1]));
        if(!task)continue;
        chunks.push(node.data.slice(end,m.index),node.parentElement.closest('pre,code,a,button')
          ?body.slice(task.at-1,task.at+2):checkbox(task,toggle&&((checked)=>toggle(task.at,checked))));
        end=m.index+m[0].length;
      }
      node.replaceWith(...chunks,node.data.slice(end));
    }
  }
  enhance(root);
}
export function enhance(root){
  for(const table of root.querySelectorAll('table')){
    if(!table.parentElement.classList.contains('mdtw')){
      const box=document.createElement('div');
      box.className='mdtw';
      table.before(box);
      box.append(table);
      table.classList.add('mdt');
    }
    const wrap=table.parentElement;
    wrap.tabIndex=0;
    wrap.setAttribute('role','region');
    wrap.setAttribute('aria-label',table.caption?.textContent||'문서 표');
  }
  for(const pre of root.querySelectorAll('pre[title="mermaid"]')){
    pre.className='mermaid-host';
    pre.dataset.mermaidSrc=pre.textContent;
  }
  for(const p of root.querySelectorAll('.md p')){
    if(!p.querySelector('br')||!p.textContent.includes('::'))continue;
    let row=p.cloneNode(false);
    for(const node of [...p.childNodes]){
      if(node.nodeName==='BR'){p.before(row);row=p.cloneNode(false)}
      else row.append(node);
    }
    p.replaceWith(row);
  }
  for(const item of root.querySelectorAll('p,div,li')){
    if(item.closest('pre,code,.codeblk')||item.querySelector('div,p,ul,ol'))continue;
    const custom=widget(item.textContent,root);
    if(custom){item.replaceWith(custom);continue}
  }
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode()){
    const t=walker.currentNode;
    if(t.data.includes('/api/wiki-media?')&&!t.parentElement.closest('pre,code,a,button'))nodes.push(t);
  }
  for(const node of nodes){
    const parts=[];let last=0;
    for(const m of node.data.matchAll(mediaPattern)){
      parts.push(node.data.slice(last,m.index),figure(m));
      last=m.index+m[0].length;
    }
    if(last)node.replaceWith(...parts,node.data.slice(last));
  }
  if(root.querySelector('.mermaid-host'))void window.ACH_PREVIEW?.hydrateMermaid(root);
}
