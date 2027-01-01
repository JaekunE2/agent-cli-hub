'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const [dir,file]=process.argv.slice(2);
const records=[];
for(const theme of ['light','dark','black','neural','matrix'])for(const width of [1280,390]){
 const pages=JSON.parse(fs.readFileSync(path.join(dir,width+'-'+theme+'.json'),'utf8'));
 for(const page of pages){
  a.equal(page.theme,theme);a.equal(page.width,width);
  const counts=new Map();
  for(const {group:kind,key,label,state} of page.rows){
   if(state!=='비활성')continue;
   const k=JSON.stringify([kind,key,label]),nth=(counts.get(k)||0)+1;
   counts.set(k,nth);
   records.push({id:records.length+1,screen:page.name,theme,width,kind,key,label,state,nth});
  }
 }
}
a(records.length>0);
fs.writeFileSync(file,JSON.stringify(records),{flag:'wx'});
console.log(records.length,'disabled controls');
