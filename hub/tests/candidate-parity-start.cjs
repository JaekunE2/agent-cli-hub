'use strict';
module.exports=async ctx=>{
  const {p,chat,model,mode,read,hit,a,keep}=ctx;
  await p.evaluate(id=>select({kind:'structured',id}),chat.id);
  const draft='두 가지 시안을 만들어줘';
  const input=p.locator('#view form[data-review-chat] textarea');
  await input.fill(draft);
  await hit(p.getByRole('button',{name:'여러 에이전트로 비교',exact:true}));
  const form=p.locator('[data-candidates-form] form');
  await form.waitFor();
  const field=k=>form.locator('[name='+k+']');
  a.equal(await field('prompt').inputValue(),draft);
  for(const key of ['first','second'])await field(key).selectOption(model);
  const variants=form.locator('details fieldset input');
  await variants.nth(0).fill('first');
  await variants.nth(1).fill('second');
  await field('path').fill('');
  await field('withScreen').check();
  if(mode==='record')await require('./candidate-parity-steps.cjs')({...ctx,form,field});
  else{
    await field('selector').fill('#run');
    await field('expected').fill('ready');
  }
  ctx.done=async n=>{
    await p.waitForFunction(n=>{
      const v=JSON.parse(document.querySelector('[data-candidates-results]')?.dataset.render||'null');
      return v?.state==='done'&&v.candidates.length>=n;
    },n,{timeout:80000});
    const run=await read();
    a.equal(run.state,'done');
    a.equal(run.candidates.length,n);
    a.ok(run.candidates.every(c=>c.state==='done'),JSON.stringify(run.candidates.map(c=>c.error)));
    await p.locator('.candidate-screens img').nth(n*2-1).waitFor({state:'attached',timeout:25000});
    await p.waitForFunction(()=>[...document.querySelectorAll('.candidate-screens img')].every(i=>i.complete&&i.naturalWidth));
    keep();
    return run;
  };
  ctx.submit=async el=>{
    const response=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/projects/candidates',{timeout:90000});
    const [r]=await Promise.all([response,hit(el)]);
    a.equal(r.status(),200);
  };
  await ctx.submit(form.locator('[type=submit]'));
  ctx.run=await ctx.done(mode==='record'?3:2);
  a.equal(await input.inputValue(),'');
  a.equal(await p.locator('[data-candidate-apply]').count(),2);
  a.equal(await p.locator('.candidate-screens figcaption').filter({hasText:'통과'}).count(),4);
};
