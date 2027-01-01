'use strict';
const a=require('node:assert/strict');
module.exports=async({p,q,hit,width})=>{
  const option=async s=>{
    if(await q('.wk-options').isHidden())await hit('[data-more]');
    await hit(s);
  };
  const command=async name=>{
    if(await q('.wiki-tools').isHidden())await option('[data-style]');
    await hit('[data-cmd='+name+']');
  };
  await hit('[data-chat-tools]');
  await p.getByRole('menuitem',{name:'그룹 위키'}).click();
  await hit('[data-add]');
  await q('[data-title]').fill('HTML '+width);
  await hit('[data-more]');
  await q('[data-format]').selectOption('html');
  await option('[data-source]');
  await q('.group-note-editor').fill('<p><b>First</b></p><table><tr><td>Cell</td></tr></table>'+
    '<script>bad()</script><img src="no"><a href="javascript:bad()" data-page="home">Test</a>');
  await hit('[data-preview]');
  a.equal(await q('.wiki-preview td').innerText(),'Cell');
  a.equal(await p.locator('.wiki-preview :is(script,img,a[href],[data-page])').count(),0);
  await hit('[data-preview]');
  await option('[data-source]');
  const rich=q('.wiki-rich'),original=await rich.innerText();
  await rich.focus();
  await p.keyboard.press('Control+End');
  await p.keyboard.insertText('Extra');
  const edited=await rich.innerText();
  a.match(edited,/Extra/);
  await hit('[data-preview]');
  await hit('[data-preview]');
  await command('undo');
  a.equal(await rich.innerText(),original);
  await command('redo');
  a.equal(await rich.innerText(),edited);
  await command('undo');
  await hit('[data-note-save]');
  await q('.group-note-preview b').waitFor();
  await hit('[data-note-use]');
  const value=await q('[data-chat-prompt]').inputValue();
  a.match(value,/First/);
  a.doesNotMatch(value,/bad\(|<b>|Extra/);
};
