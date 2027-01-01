'use strict';
const a=require('node:assert/strict');

module.exports=async({p,d,item,sid,server,width})=>{
  await d.locator('[data-av-review]').click();
  const editor=d.locator('.review-controls textarea'),send=d.locator('.review-controls button.primary');
  const overlay=d.locator('.review-overlay'),regions=d.locator('.review-regions button');
  const drag=async f=>{
    await overlay.scrollIntoViewIfNeeded();
    await overlay.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const {x,y,width:w,height:h}=await overlay.boundingBox();
    await p.mouse.move(x+w*f,y+h*f);
    await p.mouse.down();
    await p.mouse.move(x+w*(f+.2),y+h*(f+.16),{steps:5});
    await p.mouse.up();
  };
  const html=item.kind==='html',first='Region one '+width,second='Region two '+width;
  a(await send.isDisabled());
  if(html&&width===390){
    a(await overlay.isHidden());
    await d.locator('[data-review-drag]').tap();
  }
  await drag(.12);
  await regions.first().waitFor();
  await editor.fill(first);
  if(html){
    await d.getByRole('button',{name:'요소 지정',exact:true}).click();
    await overlay.click({position:{x:16,y:15}});
    await d.locator('.review-element-outline').waitFor();
  }else await drag(.52);
  await regions.nth(1).waitFor();
  await editor.fill(second);
  await d.locator('[data-review-full]').click();
  await editor.fill('discard me');
  await d.getByRole('button',{name:'영역 제거',exact:true}).click();
  a.equal(await regions.count(),2);
  await regions.first().click();
  a.equal(await editor.inputValue(),first);
  await send.click();
  await d.getByText(/fixture send failed/).waitFor();
  a.equal(await editor.inputValue(),first);
  a.equal(await regions.count(),2);
  await send.click();
  await regions.filter({hasText:'#1'}).waitFor({state:'detached'});
  a.equal(await editor.inputValue(),second);
  await send.click();
  await editor.waitFor({state:'detached'});
  const calls=await p.evaluate(()=>window.attempts);
  a.deepEqual(calls.map(r=>r.id),[sid,sid,sid]);
  for(const {text} of calls.slice(0,2)){
    a.match(text,/#1\n[\s\S]*Region one/);
    a.doesNotMatch(text,/#2\n|Region two|#headline|omit-field/);
    a.match(text,html?/HTML 뷰포트[\s\S]*문서 좌표/:/원본 이미지 픽셀/);
  }
  a.match(calls[2].text,/#2\n[\s\S]*Region two/);
  a.doesNotMatch(calls[2].text,/#1\n|Region one|omit-field/);
  if(html)a.match(calls[2].text,/HTML 요소: #headline/);
  const query=new URLSearchParams({session:sid,path:item.path});
  const {items}=await (await server.api('artifact-reviews?'+query)).json();
  const rows=items.filter(r=>r.comment.endsWith(' '+width));
  a.deepEqual(rows.map(r=>r.state).sort(),['discarded','pending','pending']);
  a.equal(rows.find(r=>r.state==='discarded').comment,first);
  a.deepEqual(rows.filter(r=>r.state==='pending').map(r=>r.comment).sort(),[first,second]);
  a(rows.every(r=>r.targetSid===sid));
};
