'use strict';
const a=require('node:assert/strict');
module.exports=async page=>{
  const count=await page.evaluate(async()=>{
    window.TOKEN='';
    window.actionFetch=(url,options)=>fetch(url,options);
    const {tabs}=await import('/converter-suite.js');
    const status=await (await fetch('/api/converter-kit?op=status')).json();
    const file=new File(['k,v\n한,2'],'sample.csv');
    window.saved=new Promise(resolve=>{
      tabs(document.querySelector('#view'),status,null,file,()=>{
        const c=new MessageChannel();
        c.port1.onmessage=e=>{if(e.data?.blob)resolve(e.data)};
        return c.port2;
      },(view,file,pick)=>{
        view.append(document.createElement('div'));
        return ()=>pick([file]);
      });
    });
    return status.organize.length;
  });
  a.equal(count,13);
  const tools=page.getByRole('button',{name:'정리',exact:true});
  await tools.waitFor({timeout:5000});
  a.equal(await tools.getAttribute('aria-pressed'),'true');
  await page.getByRole('combobox',{name:'작업'}).selectOption('csv-json',{timeout:5000});
  await page.getByRole('button',{name:'실행'}).click({timeout:5000});
  await page.locator('a[download]').waitFor({timeout:5000});
  const result=await page.evaluate(async()=>{
    const {ext,blob}=await window.saved;
    return [ext,blob.type,JSON.parse(await blob.text()),document.body.scrollWidth<=innerWidth];
  });
  a.deepEqual(result,['json','application/json',[{k:'한',v:'2'}],true]);
};
