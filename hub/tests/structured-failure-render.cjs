'use strict';
const a=require('node:assert/strict');
module.exports=async(open,width,id,clusters)=>{
  const page=await open(width,null,width===390);
  await page.evaluate(id=>select({kind:'structured',id}),id);
  const summary=page.locator('[data-provider-report] summary');
  if(width===390)await summary.tap();
  else await summary.press('Enter');
  const detail=page.locator('[data-provider-report][open]');
  await detail.waitFor();
  const lang=await page.locator('html').getAttribute('lang'),en=lang==='en';
  a.ok(en||lang==='ko');
  if(process.env.ACH_LANG)a.equal(lang,process.env.ACH_LANG.startsWith('ko')?'ko':'en');
  const kinds=en?{
    compiler:'Compiler error',link:'Linker error',dependency:'Dependency error',
    configuration:'Build configuration error',build:'Build failure'
  }:{
    compiler:'컴파일 오류',link:'링크 오류',dependency:'의존성 오류',configuration:'빌드 설정 오류',build:'빌드 실패'
  };
  const body=await detail.innerText();
  if(en)a.ok(!/[가-힣]/.test(body),'Untranslated report');
  for(const {kind,key,count} of clusters){
    const label=kind?kinds[kind]:(en?'Failed':'실패');
    a.ok(body.includes(label+' '+key.slice(0,12)+' · '+count+(en?'×':'회')),kind||'generic');
  }
  a.ok(!/private|node_modules|run_command|Bearer|TS2322|LNK1104|MSB1001|[a-f0-9]{13}/i.test(body));
  a.ok(await detail.evaluate(el=>document.documentElement.scrollWidth<=innerWidth+1&&
    [el,...el.children].every(node=>node.scrollWidth<=node.clientWidth+1)));
  const safe=await page.evaluate(()=>{
    const html=structuredProviderReport({requests:1,tools:{clusters:[
      {key:'a'.repeat(64),kind:'private',count:2},
      {key:'b'.repeat(64),kind:'__proto__',count:2},
      {key:['c'.repeat(64)],kind:'compiler',count:2},
      {key:'private path',kind:'compiler',count:2}
    ]}});
    return !/private|proto|cccccccccccc|object Object/.test(html);
  });
  a.ok(safe);
  if(width===390)await summary.tap();
  else await summary.press('Space');
  await detail.waitFor({state:'hidden'});
  console.log('PASS K9 report '+width+'px '+(en?'en':'ko')+' keyboard/touch, width and private values');
  await page.close();
};
