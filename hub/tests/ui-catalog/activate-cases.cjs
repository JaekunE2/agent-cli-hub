'use strict';
// Read the fully quoted CSV exported with the Hub comparison. Only the
// synthetic catalog labels are accepted here. No text is sent to a service.
const fs=require('node:fs'),a=require('node:assert/strict');
const names={화이트:'light',다크:'dark',블랙:'black',뉴럴:'neural',매트릭스:'matrix'};
const lines=fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
a(lines.shift().startsWith('"화면","테마","너비(px)"'));
const exhaustive=process.argv[4]==='--all-screens';
a(process.argv.length===4||exhaustive&&process.argv.length===5);
const rows=new Map(),screens=[];
for(const line of lines){
 const cells=[...line.matchAll(/(?:^|,)"((?:[^"]|"")*)"(?=,|$)/g)].map(m=>m[1].replaceAll('""','"'));
 a.equal(cells.length,9);
 const [screen,palette,size,kind,key,label,state,nth]=cells;
 const theme=names[palette],width=Number(size);
 a(theme&&[390,1280].includes(width));
 a(/^[1-9]\d*$/.test(nth));
 const item={screen,width,kind,key,label,state,theme,nth:+nth};
 if(exhaustive){screens.push({id:screens.length+1,...item});continue}
 const id=JSON.stringify([size,kind,key,label,state,nth]);
 if(!rows.has(id))rows.set(id,[]);
 const bucket=rows.get(id);
 if(!bucket.some(x=>x.theme===theme))bucket.push(item);
}
// Keep the first instance IDs stable while adding duplicate buttons in a section.
const ordered=Array.from(rows.values()).sort((a,b)=>a[0].nth-b[0].nth);
const cases=exhaustive?screens:ordered.map((b,i)=>({id:i+1,...b[i%b.length]}));
fs.writeFileSync(process.argv[3],JSON.stringify(cases),{flag:'wx'});
console.log(cases.length,exhaustive?'screen and theme cases':'distinct control states by viewport');