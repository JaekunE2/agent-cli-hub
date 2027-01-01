'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  const star=p.locator('#side .srow:visible .fav[data-fav]').first();
  const row=star.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," srow ")][1]');
  await row.hover();
  await star.hover();
  await p.waitForTimeout(180);
  const read=el=>{
    const c=getComputedStyle(el);
    return {transform:c.transform,duration:c.transitionDuration,easing:c.transitionTimingFunction,
      property:c.transitionProperty,outline:c.outlineStyle,ink:c.getPropertyValue('--card-art').trim()};
  };
  const hover=await star.evaluate(read);
  a.ok(hover.property.includes('transform'),JSON.stringify(hover));
  a.equal(hover.ink,'none');
  a.match(hover.transform,/1\.1/);
  await p.mouse.down();
  await p.waitForTimeout(180);
  a.match((await star.evaluate(read)).transform,/0\.94/);
  await p.mouse.up();
  const variants=['[data-hopen-new]','.sheet-hd button.ghost','[data-hide-record]','[data-hresume]'];
  const buttons=await Promise.all(variants.map(sel=>p.locator('#view '+sel).first().evaluate(read)));
  for(const s of buttons){
    a.equal(s.duration,buttons[0].duration,JSON.stringify(buttons));
    a.equal(s.easing,buttons[0].easing);
    a.ok(s.property.includes('transform'));
  }
  await p.locator('#view [data-hopen-new]').first().focus();
  await p.keyboard.press('Tab');
  a.ok(await p.evaluate(()=>document.activeElement.matches(':focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'));
  await p.emulateMedia({reducedMotion:'reduce'});
  await row.hover();
  await star.hover();
  const reduced=await star.evaluate(read);
  a.equal(reduced.transform,'none');
  a.equal(reduced.duration,'0s');
  console.log('PASS favorite hover, press, focus, motion and reduced motion');
};
