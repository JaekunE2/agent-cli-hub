'use strict';
const assert=require('node:assert/strict');
module.exports=async({open,errors},width,height,timezoneId)=>{
  const page=await open(width,null,width<=390);
  await page.setViewportSize({width,height});
  if(timezoneId){
    const emulation=await page.context().newCDPSession(page);
    await emulation.send('Emulation.setTimezoneOverride',{timezoneId});
    assert.equal(await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),timezoneId);
  }
  const endpoint='/api/webapps/hud-studio/view/hub-brief';
  // Chromium also logs the deliberate HTTP 503s used to exercise retry and offline states.
  const expected=[];
  page.on('console',m=>{
    if(m.type()==='error'&&m.location().url.endsWith(endpoint)&&
        /^Failed to load resource: the server responded with a status of 503\b/.test(m.text()))
      expected.push(m.text().slice(0,100));
  });
  async function close(){
    await page.close();
    assert.deepEqual(errors,expected);
    errors.length=0;
  }
  return {page,close};
};
