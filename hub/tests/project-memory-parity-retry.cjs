'use strict';
module.exports=async({p,a,q,use,api,id,remove,ready,field},draft)=>{
  await p.evaluate(()=>{
    const fetch=window.fetch;
    window.fetch=(path,options)=>{
      if(String(path).includes('/api/project-memory')&&options?.method==='POST'
        &&JSON.parse(options.body).action==='remove'){
        window.fetch=fetch;
        return new Promise(resolve=>{
          window.rejectSyntheticRemove=()=>resolve(Response.json({error:'저장소 사용 불가'},{status:409}));
        });
      }
      return fetch(path,options);
    };
  });
  await use(remove);
  await use(p.locator('.hub-confirm [value=ok]'));
  await p.waitForFunction(()=>typeof window.rejectSyntheticRemove==='function');
  a.ok(await remove.isDisabled());
  a.ok(await q('[data-save]').isDisabled());
  a.ok(await field.isDisabled());
  await p.evaluate(()=>window.rejectSyntheticRemove());
  await ready();
  await q('[role=status]').filter({hasText:'저장소 사용 불가'}).waitFor();
  a.equal(await field.inputValue(),draft);
  a.ok(await remove.isEnabled());
  a.match((await api('read',{id})).text,/삭제 대상 기록/);
};
