'use strict';
const a=require('node:assert/strict');
module.exports=async c=>{
  const {p,field,act,choose,el,menu,all}=c;
  a.ok(await field.inputValue());
  await field.press('Control+/');
  await menu.locator('input').fill('nonexistent-321');
  a.equal(await menu.locator('.wk-items button').count(),0);
  await p.keyboard.press('Enter');
  a.ok(await menu.isVisible());
  await p.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await choose('하위 문서');
  a.equal(await el('[data-title]').inputValue(),'');
  a.equal(await field.inputValue(),'');
  await act(el('[data-note-mode]'));
  await act(el('[data-note-mode]'));
  for(const [label,text] of [['회의록','참석자'],['의사결정','선택지'],['문제 해결','재현 방법']]){
    await field.fill('');
    await choose('빈 문서 서식',label);
    a.ok((await field.inputValue()).includes(text),label);
  }
  await field.fill('보존');
  await choose('빈 문서 서식');
  await choose('하위 문서');
  a.equal(await field.inputValue(),'보존');
  await field.fill('A\n\nB');
  await field.press('Control+End');
  for(const [cmd,value] of [['아래로 이동','A\n\nB'],['위로 이동','B\n\nA'],['위로 이동','B\n\nA'],
    ['아래로 이동','A\n\nB'],['복제','A\n\nB\n\nB']]){
    await choose(cmd);
    a.equal(await field.inputValue(),value,cmd);
  }
  await field.fill('');
  await choose('문서 연결','제목 직접 입력');
  a.equal(await field.inputValue(),'[[문서 제목]]');
  c.blocks=[];
  for(const [label,id,kind] of all){
    if(['move','action','file'].includes(kind))continue;
    const sub={term:'샘플 CLI',artifacts:'샘플 CLI',projects:'프로젝트 A','[[{문서 제목}]]':'예시'}[id];
    await field.fill('');
    await choose(label,sub);
    const text=await field.inputValue();
    if(kind==='link')a.ok(text.startsWith('::연결 '+id+' | '),label);
    else if(kind==='span')a.equal(text,'[[예시]]');
    else a.equal(text,id.replace(/\{(.*)\}/,'$1'),label);
    c.blocks.push(text.replace('두 번째 탭 | 내용','두 번째 탭 | 다음 탭'));
  }
};
