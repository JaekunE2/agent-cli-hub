'use strict';
const a=require('node:assert/strict');

module.exports=async(p,desktop)=>{
  const buttons=p.locator('#termsBody .card[data-term] .hd .t');
  const first=buttons.first(),next=desktop?buttons.nth(1):p.locator('#termsBody .card[data-term] .mini-output').first();
  async function focused(button){
    const result=await button.evaluate(el=>{
      const r=el.getBoundingClientRect(),s=getComputedStyle(el);
      const card=el.closest('.card').getBoundingClientRect();
      const pad=Math.max(0,parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset));
      const active=document.activeElement;
      return {
        focus:active===el?'target':active.tagName+'.'+active.className,
        visible:el.matches(':focus-visible')&&s.outlineStyle==='solid'&&parseFloat(s.outlineWidth)>=2
          &&s.outlineColor!==s.backgroundColor&&s.outlineColor!=='rgba(0, 0, 0, 0)',
        inside:r.left-pad>=card.left&&r.top-pad>=card.top&&r.right+pad<=card.right&&r.bottom+pad<=card.bottom,
        clear:[r.top+3,r.top+r.height/2,r.bottom-3].every(y=>el.contains(document.elementFromPoint(r.left+r.width/2,y)))
      };
    });
    a.deepEqual(result,{focus:'target',visible:true,inside:true,clear:true});
  }
  for(const theme of ['light','dark','black','neural','matrix']){
    await p.evaluate(theme=>applyTheme(theme,{remote:true}),theme);
    await p.locator('[data-tview-mode="cards"]').press('Tab');
    await focused(first);
    await p.keyboard.press('Tab');
    await focused(next);
    const outside=await p.locator('#termsBody .card[data-term]').evaluateAll(cards=>cards.some(card=>{
      const box=card.getBoundingClientRect();
      return [...card.querySelectorAll('button')].some(button=>{
        const r=button.getBoundingClientRect();
        return r.width&&(r.left<box.left||r.right>box.right||r.top<box.top||r.bottom>box.bottom);
      });
    }));
    a.equal(outside,false,theme);
  }
  if(!desktop){
    await p.keyboard.press('Enter');
    await p.locator('.mini-snapshot').filter({hasText:'Ready '}).waitFor();
    await p.keyboard.press('Escape');
    await p.locator('.mini-snapshot').waitFor({state:'detached'});
    await focused(next);
  }
  await p.keyboard.press('Shift+Tab');
  await focused(first);
};
