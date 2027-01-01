'use strict';
module.exports=async c=>{
  const {p,get,press,check,body,audit}=c;
  const field=get('.wk-editor textarea'),menu=get('dialog.wk-menu'),search=menu.locator('input');
  const key=k=>p.keyboard.press(k);
  await press(get('[data-note-mode]'));
  await field.fill('');
  await field.press('/');
  await search.waitFor();
  check(await menu.locator('.wk-items button').count()>=8,'quick menu');
  await key('ArrowDown');
  check(await menu.locator('.wk-on').getAttribute('aria-label')==='체크리스트','arrow');
  await key('Escape');
  await menu.waitFor({state:'detached'});
  check(await field.evaluate(el=>document.activeElement===el),'slash focus');
  await press(get('[data-insert]'));
  const more=menu.getByRole('button',{name:'모든 블록 보기'});
  if(await more.count())await press(more);
  const labels=await menu.locator('.wk-items button').evaluateAll(bs=>bs.map(b=>b.ariaLabel));
  const names=await p.evaluate(async()=>(await import('/wiki-commands.js')).commands.map(c=>c[0]));
  check(names.every(n=>labels.includes(n))&&labels.includes('빈 문서 서식'),'all blocks');
  await audit('menu','.wk-menu input,.wk-menu button');
  await search.fill('표');
  await key('Enter');
  await menu.waitFor({state:'detached'});
  check((await field.inputValue()).includes('| --- |'),'insert table');
  await require('./wiki-components-format.cjs')(c);
  await require('./wiki-components-input.cjs')(c);
  await require('./wiki-components-upload.cjs')(c);
  await field.fill(body);
  await field.press('Control+Home');
  await field.press('Tab');
  check(await p.evaluate(()=>!!document.activeElement.closest('.drw-panel')&&
    document.activeElement.matches(':focus-visible')),'Tab focus');
  await press(get('[data-more]'));
  await get('.wk-options').waitFor();
  await audit('options','.wk-options :is(button,select)');
  await press(get('[data-style]'));
  const visible=await get('.wiki-tools button:visible').count()===7;
  check(visible,'formatting controls');
  if(c.width===1280)check(await get('.wiki-tools button').first().evaluate(b=>document.activeElement===b),'tools focus');
  if(!visible){
    // Keep the keyboard failure and inspect the remaining controls by pointer.
    if(await get('.wk-options').isHidden())await get('[data-more]').click();
    await get('[data-style]').click();
  }
  await audit('tools','.wiki-controls button,.drw-foot button,.wk-tray a');
  await key('Escape');
  check(await get('.wiki-tools').isHidden(),'hide tools');
  await press(get('.wk-tray button'));
  await menu.locator('form').waitFor();
  await audit('image','.wk-menu form :is(input,select,button)');
  await menu.locator('select').first().selectOption({label:'75%'});
  await press(menu.locator('[value=apply]'));
  await menu.waitFor({state:'detached'});
  c.expected=body.replace('#image-100-center','#image-75-center');
  check(await field.inputValue()===c.expected,'image settings preserve body');
};
