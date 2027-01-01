'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  const bad=['#L3','name@site.invalid','mailto:name@site.invalid','ftp://host/test.js','custom://test.md',
    'file://remote/a.md','file:////server/share.js','\\\\server\\share\\x.js','//server/share/x.js',
    '../escape.js','조각/../escape.js','C:/소스/../상위.md','file:///C:/%2E%2E/상위.md',
    'C:/소스/%2F이동.js','C:/소스/%00.js','C:/소스/%EF.js','C:/소스/name.exe','x.js;del y.js',
    'x.js|copy y.js','$(echo).js','javascript:alert.js','<script>.js','%3Cscript%3E.js',
    'code.js#anchor','x.md?cmd=echo','echo%20%26%26%20del.js','C:/경로/실행.js#abc'];
  const results=await p.evaluate(bad=>{
    const tree=document.createElement('template');
    const fileLinks=source=>{
      tree.innerHTML=md(source,true);
      return tree.content.querySelectorAll('.artlink').length;
    };
    const invalid=bad.map((target,i)=>fileLinks('[검사]('+target+')')?i:-1).filter(i=>i>=0);
    const code=fileLinks(String.fromCharCode(96)+'[검사](코드.js)'+String.fromCharCode(96));
    tree.innerHTML=md('[외부](https://example.invalid/demo.js) [참조](conversation://demo-test)');
    return {invalid,code,url:tree.content.querySelector('a')?.href,
      ref:tree.content.querySelector('[data-open-reference-session]')?.dataset.openReferenceSession};
  },bad);
  a.deepEqual(results,{invalid:[],code:0,url:'https://example.invalid/demo.js',ref:'demo-test'});
};
