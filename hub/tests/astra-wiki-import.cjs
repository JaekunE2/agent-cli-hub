'use strict';
const a=require('node:assert/strict');
const themes=require('./astra-wiki-themes.cjs');
module.exports=async c=>{
 const {p,q,key,hit,title}=c;
 await p.evaluate(title=>{
  const first='concepts/문서.md',second='raw/항목.md';
  wikiMap([{title,id:first,out:[second],back:[]},{title:'부록',id:second,back:[first],out:[]}],
   page=>window.wikiTarget=page.title);
 },title);
 const search=q('[aria-label="지도 검색"]'),filter=q('[aria-label="지도 분류"]');
 await search.fill('음소거');
 a.equal(await q('[data-map] button').count(),0);
 await search.clear();
 await filter.selectOption('raw');
 a.equal(await q('[data-map] button').count(),1);
 await filter.selectOption('');
 await q('[data-map] button').first().focus();
 a.ok(await q('[data-map] path').last().getAttribute('d'));
 await themes(c,'map');
 await key('Enter');
 a.equal(await p.evaluate(()=>wikiTarget),title);
 await p.evaluate(()=>wikiWork('자료 학습',{originals:true,importFiles:true,background:true,
  call:async(action,{url})=>{
   if(action!=='clip')throw Error('unexpected call');
   if(url.endsWith('/fail'))throw Error('가져오기 실패');
   return {url,type:'text/html',body:'<article>첫 문서<script>무시</script></article>'};
  }},()=>{}));
 const field=q('[data-wiki-work] textarea'),picker=q('[data-wiki-work] input[type=file]');
 const status=q('[data-wiki-work] [role=status]');
 await themes(c,'import');
 await hit('[data-run-wiki]');
 a.match(await status.textContent(),/내용을 입력/);
 await hit('[data-wiki-work] summary');
 await hit('[data-clip]');
 a.match(await status.textContent(),/HTTPS/);
 const url=q('[data-wiki-work] [type=url]');
 await url.fill('https://example.invalid/fail');
 await hit('[data-clip]');
 a.match(await status.textContent(),/실패/);
 await url.fill('https://example.invalid/demo');
 await hit('[data-clip]');
 a.ok((await field.inputValue()).endsWith('첫 문서'));
 const file=(name,s)=>({name,mimeType:'text/plain',buffer:Buffer.from(s)});
 await picker.setInputFiles(file('무효.dat','bad'));
 a.match(await status.textContent(),/지원하지/);
 await picker.setInputFiles([file('안내.md','가'),file('규칙.txt','나')]);
 await q('[data-preview-doc]').selectOption('1');
 a.equal(await field.inputValue(),'나');
 await field.fill('수정');
 await q('[data-preview-doc]').selectOption('0');
 a.equal(await field.inputValue(),'가');
 await hit('[data-queue-wiki]');
 await q('[data-wiki-agent]').selectOption('claude');
 await key('Escape');
 await q('[data-wiki-work]').waitFor({state:'detached'});
};
