'use strict';
module.exports=async c=>{
  const {p,width,get,press,host,check,audit}=c;
  const field=get('.wk-editor textarea');
  const inspect=async (stage,node)=>{
    const area=get(node);
    await area.waitFor();
    const selectors=['h1,h2,h3','table td','.wk-check','figure img','blockquote','hr','pre',
      'ol','ul','a[href*="guide"]','details summary','math','meter',
      ...['탭','안내','카드','연결','목차','단'].map(n=>'.wk-widget[data-kind="'+n+'"]')];
    for(const s of selectors)check(await area.locator(s).first().isVisible(),stage+' '+s);
    const image=area.locator('figure img');
    if(await image.count()){
      await image.scrollIntoViewIfNeeded();
      check(await image.evaluate(async el=>{await el.decode();return el.naturalWidth===480}),'loaded image');
    }
    await area.evaluate(el=>{el.scrollTop=0;el.closest('.wiki-page').scrollTop=0});
    await audit(stage,node+' :is(img,table,blockquote,hr,pre,a,button,summary,.wk-check,.wk-widget)');
    await require('./wiki-components-widgets.cjs')(c,area,stage);
  };
  await press(get('[data-preview]'));
  await inspect('preview','.wiki-preview');
  const preview=get('.wiki-preview');
  await press(preview.locator('.wk-media button'));
  await p.locator('.wk-zoom').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('.wk-zoom').waitFor({state:'detached'});
  const task=preview.locator('.wk-check').first();
  if(width===390)await task.tap();else await task.press('Space');
  await press(get('[data-preview]'));
  const draft=c.expected.replace('- [ ]','- [x]');
  check(await field.inputValue()===draft,'preview draft');
  await press(get('[data-note-mode]'));
  await press(p.locator('dialog.hub-confirm [value=cancel]'));
  check(await field.inputValue()===draft,'cancel preserves edits');
  if(width===390)await press(get('[data-note-save]'));else await field.press('Control+s');
  await host.getByText('저장됨',{exact:true}).waitFor();
  await inspect('read','article.group-note-preview');
  check(await get('article .wiki-link').count()>0,'wiki link');
  await require('./wiki-components-read.cjs')(c);
};
