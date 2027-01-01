'use strict';
const a=require('node:assert/strict');
module.exports=async({field,act,choose,el,all},formats,p)=>{
  const rich=el('.wiki-rich'),problems=[];
  const options=async()=>{
    if(await el('.wk-options').isHidden())await act(el('[data-more]'));
  };
  await field.fill('');
  await options();
  await el('[data-format]').selectOption('html');
  await rich.waitFor();
  for(const mode of ['서식','원본']){
    if(mode==='원본'){
      await options();
      await act(el('[data-source]'));
      await field.waitFor();
    }
    const target=mode==='원본'?field:rich;
    for(const [label,id,kind] of all){
      if(['action','move'].includes(kind))continue;
      const sub={term:'샘플 CLI',artifacts:'샘플 CLI',projects:'프로젝트 A','[[{문서 제목}]]':'예시'}[id];
      // Clearing text alone retains the previous heading/list and noneditable media.
      if(target===rich)await reset();
      else await field.fill('');
      await target.focus();
      if(kind==='file'){
        const [,name,mimeType,buffer]=formats.find(r=>r[0]===label);
        const [d]=await Promise.all([p.waitForEvent('filechooser'),choose(label)]);
        await d.setFiles({name,mimeType,buffer});
        await p.waitForFunction(()=>!document.querySelector('.wk-editor[aria-busy]'));
      }else await choose(label,sub);
      const text=await field.inputValue();
      const good=await field.evaluate((t,[label,id,tag])=>{
        const doc=new DOMParser().parseFromString(t.value,'text/html').body;
        if(tag==='file')return doc.textContent.includes('/api/wiki-media?');
        if(tag==='link')return doc.textContent.includes('::연결 '+id+' | ');
        if(tag==='span')return doc.textContent.includes('[[예시]]');
        if(tag==='hr')return !!doc.querySelector('hr');
        if(tag==='table')return doc.querySelectorAll('td').length===2;
        if(label==='Mermaid 다이어그램')return !!doc.querySelector('pre[title=mermaid]');
        if(tag==='p')return doc.textContent.includes(id.replace(/\{(.*)\}/,'$1'));
        return !!doc.querySelector(tag)?.textContent.trim();
      },[label,id,kind]);
      if(!good)problems.push(mode+' '+label+' '+text.length);
    }
    if(target===rich)await reset();
    await target.fill('보존');
    a.ok((await field.inputValue()).includes('보존'),mode+' before template');
    await choose('빈 문서 서식');
    a.ok((await field.inputValue()).includes('보존'));
  }
  a.equal(problems.length,0,problems.join(', '));
  function reset(){
    return rich.evaluate(node=>{
      node.replaceChildren();
      node.dispatchEvent(new Event('input',{bubbles:true}));
    });
  }
};
