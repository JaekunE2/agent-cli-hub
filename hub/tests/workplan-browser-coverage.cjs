'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const file=name=>path.join(__dirname,name);
const text=name=>fs.readFileSync(file(name),'utf8');
const groups=Object.values(require('./workplan-groups.cjs')).flat();
const core=groups.filter(x=>x.endsWith('-browser')).map(s=>s.slice(0,-8));
const previous=['chat','sessions','tools','display'].flatMap(k=>
  text('ui-regression/'+k+'.txt').trim().split(/\s+/));
a.equal(previous.length,394);
a.equal(new Set(previous).size,previous.length);
a.equal(new Set(core).size,core.length);
const direct=[...new Set([...core,...previous])];
const through=['memory-boundary','usage-existing-fast'];
for(const name of through){
  a(groups.includes(name));
  a(text(name+'.cjs').includes("require('./"+name+"-browser.cjs')"));
}
const extra=['product-assets','openclaw-naver'];
const legacy=[];
for(const line of text('../../docs/workplan/VERIFY_LEGACY.md').split(/\r?\n/)){
  if(!line.startsWith('| `'))continue;
  const row=line.match(/^\| `([a-z0-9 -]+)` \| `([a-z0-9 -]+)` \| .+ \|$/);
  a(row,line);
  legacy.push(...row[1].split(' '));
  for(const name of row[2].split(' '))a(core.includes(name),'Unknown workplan test '+name);
}
const files=fs.readdirSync(__dirname).filter(s=>s.endsWith('-browser.cjs'));
const known=[...direct,...through,...extra,...legacy].map(n=>n+'-browser.cjs');
a.equal(known.length,new Set(known).size,'Duplicate coverage entry');
a.deepEqual(known.sort(),files.sort(),'Classify new or retired browser files');
console.log('Browser inventory',files.length,'direct',direct.length,'via wrapper',through.length,
  'offline',extra.length,'legacy mapped',legacy.length);
