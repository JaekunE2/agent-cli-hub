'use strict';
module.exports=async({p,field,rich,option,command,word,click,check,styles})=>{
  const source=async()=>click(await option('[data-source]'));
  const selectors={formatBlock:'h2',bold:'b,strong',italic:'i,em',insertUnorderedList:'ul li',insertOrderedList:'ol li'};
  for(const [cmd] of styles){
    for(const selected of [false,true]){
      await field.fill('<p>'+word+'</p>');
      await source();
      await rich.press(selected?'Control+a':'Control+End');
      await command(cmd);
      if(!selected)await p.keyboard.insertText('Z');
      const tag=rich.locator(selectors[cmd]),result=await tag.allTextContents();
      check(result.some(s=>s.includes(selected?word:'Z')),'rich '+cmd+' '+(selected?'selected':'caret'));
      if(selected&&cmd==='bold'){
        await command('undo');
        check(await rich.innerText()===word&&await tag.count()===0,'rich undo');
        await command('redo');
        check(await tag.count()>0,'rich redo');
      }
      await source();
      check((await field.inputValue()).includes(word),'retain raw '+cmd);
    }
  }
  await field.fill('<p>[ ] 검토</p><blockquote>확인</blockquote><hr><p><a href="http://127.0.0.1/docs">링크</a></p>');
  await source();
  const link=rich.locator('a');
  check(await link.getAttribute('rel')==='noopener noreferrer','safe html link');
  await click(rich.locator('.wk-check'));
  check((await field.inputValue()).includes('[x] 검토'),'rich check');
  await source();
  check(!(await field.inputValue()).includes('wk-inline'),'raw contains no UI');
  await field.fill('');
  await source();
  await rich.evaluate(el=>{
    el.focus();
    const clipboardData=new DataTransfer();
    clipboardData.setData('text/html','<p style="padding:9px"><i>인용 본문</i></p>');
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
  });
  check((await rich.innerText()).includes('인용 본문')&&!await rich.locator('[style*="padding"]').count(),
    'sanitized HTML paste');
};
