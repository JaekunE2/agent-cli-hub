'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async(dir,get)=>{
  const js=dir+'/example.cjs',json=dir+'/sample.json',sentinel=dir+'/should-not-exist';
  const old=fs.readFileSync(js),before=fs.readFileSync(json);
  try{
    fs.writeFileSync(js,'require("node:fs").writeFileSync('+JSON.stringify(sentinel)+',"bad");  \n');
    fs.writeFileSync(json,'{');
    const d=await get('impact',{});
    a.deepEqual(d.regression,{checked:2,errors:['sample.json'],skipped:0});
    a(d.check.includes('example.cjs:1'));
    a(d.refs.includes('related.spec.cjs'));
    a.equal(fs.existsSync(sentinel),false);
    fs.writeFileSync(js,'module.exports = ;\n');
    fs.writeFileSync(json,'{"ok":1}\n');
    const j=await get('impact',{file:'example.cjs'});
    a.deepEqual(j.regression.errors,['example.cjs']);
    a.deepEqual(j.files,['example.cjs']);
    console.log('PASS Git impact, references, whitespace, JS + JSON syntax without execution');
  }finally{
    fs.writeFileSync(js,old);
    fs.writeFileSync(json,before);
  }
};
