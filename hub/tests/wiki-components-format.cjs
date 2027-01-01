'use strict';
const styles=[
  ['formatBlock','## ','','h2'],['bold','**','**','strong'],['italic','*','*','em'],
  ['insertUnorderedList','- ','','ul><li'],['insertOrderedList','1. ','','ol><li']
];
module.exports=async c=>{
  const {p,get,width,check}=c;
  const field=get('.wk-editor textarea'),rich=get('.wiki-rich');
  const click=el=>width===390?el.tap():el.click();
  const dismiss=async text=>{
    const note=p.locator('.toast-item').filter({hasText:text});
    await note.waitFor();
    const close=note.locator('.toast-close');
    check(await close.getAttribute('aria-label')==='알림 닫기','dismiss '+text);
    await click(close);
    await note.waitFor({state:'detached'});
  };
  const option=async s=>{
    if(await get('.wk-options').isHidden())await click(get('[data-more]'));
    return get(s);
  };
  const command=async cmd=>{
    const btn=get('[data-cmd='+cmd+']');
    if(await btn.isHidden())await click(await option('[data-style]'));
    await click(btn);
  };
  const word='본문 Review';
  Object.assign(c,{field,rich,option,command,word,click,dismiss,styles});
  const select=async selection=>{
    await field.fill(word);
    await field.press(selection?'Control+a':'End');
  };
  for(const html of [false,true]){
    if(html){
      await field.fill('');
      await (await option('[data-format]')).selectOption('html');
      await click(await option('[data-source]'));
    }
    for(const [cmd,l,r,tag] of styles){
      const left=html?'<'+tag+'>':l,right=html?'</'+tag.split('><').reverse().join('></')+'>':r;
      for(const selection of [false,true]){
        await select(selection);
        await command(cmd);
        const expected=selection?left+word+right:word+left+right;
        const name=(html?'source':'md')+' '+cmd+' '+(selection?'selected':'caret');
        check(await field.inputValue()===expected,name);
        check(await field.evaluate(f=>f.selectionEnd-f.selectionStart)===(selection?word.length:0),name+' range');
        if(selection&&cmd==='bold'){
          await command('undo');
          check(await field.inputValue()===word,name+' undo');
          await command('redo');
          check(await field.inputValue()===expected,name+' redo');
        }
      }
    }
    if(!html)for(const [key,mark] of [['b','**'],['i','*']]){
      await select(true);await field.press('Control+'+key);
      check(await field.inputValue()===mark+word+mark,'shortcut '+key);
    }
  }
  await require('./wiki-components-rich.cjs')(c);
  await (await option('[data-format]')).selectOption('markdown');
};
