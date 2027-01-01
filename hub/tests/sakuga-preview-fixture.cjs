'use strict';
const assert=require('node:assert/strict');
const {effects,live,standard}=require('./sakuga-preview-cases.cjs');
module.exports=async page=>{
  const cases=[...effects,...live,...standard];
  assert.equal(new Set(cases).size,82);
  assert.deepEqual([effects.length,live.length+standard.length],[51,31]);
  for(const name of cases){
    await page.evaluate(sample=>{
      const frame=document.createElement('iframe');
      frame.sandbox='allow-scripts';
      frame.style.cssText='position:fixed;inset:0;z-index:9999;height:320px';
      frame.dataset.preview=sample;
      frame.srcdoc='<main></main><script src="sakuga-core.js"></script>'+
        '<script src="sakuga-controls.js"></script>'+
        '<script src="sakuga-preview.js" data-sample="'+sample+'"></script>';
      document.body.append(frame);
    },name);
    const frame=page.frameLocator('[data-preview="'+name+'"]');
    if(name.startsWith('fx-')){
      await frame.getByRole('button',{name:'다시 재생'}).click();
      await frame.locator('canvas.sakuga-fx').waitFor({state:'attached'});
    }else{
      const tag='sakuga-'+(name==='secondary'?'button':name);
      const control=frame.locator('main > '+tag).last();
      await control.waitFor({state:'attached'});
      assert.ok(await control.evaluate(el=>el.ready&&el.shadowRoot.childElementCount),tag);
    }
    await page.locator('[data-preview="'+name+'"]').evaluate(el=>el.remove());
  }
};
