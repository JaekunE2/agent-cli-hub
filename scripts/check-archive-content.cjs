'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict');

function zipFiles(tool,archive,root,names){
  const expected=new Set(names),seen=new Set(),files=[];
  const listing=cp.execFileSync(tool,['l','-slt','-ba','-sccUTF-8',archive],
    {windowsHide:true,encoding:'utf8',maxBuffer:32<<20});
  for(const item of listing.trimEnd().split(/\r?\n\r?\n/)){
    const raw=/^Path = (.+)$/m.exec(item)?.[1];
    assert(raw,'Invalid ZIP listing');
    const name=raw.replaceAll('\\','/'),key=name.toLowerCase();
    assert(!seen.has(key)&&!name.includes(':')&&!name.split('/').some(n=>!n||n==='.'||n==='..'),
      'Duplicate or unsafe ZIP path: '+name);
    seen.add(key);
    if(/^Folder = \+$/m.test(item)){
      assert(fs.lstatSync(path.join(root,name)).isDirectory(),'Unexpected ZIP directory: '+name);
      continue;
    }
    assert(expected.delete(name),'Unexpected ZIP file: '+name);
    assert.equal(Number(/^Size = (\d+)$/m.exec(item)?.[1]),fs.statSync(path.join(root,name)).size,
      'ZIP length mismatch: '+name);
    files.push(name);
  }
  assert.equal(expected.size,0,'ZIP omitted payload files');
  return files;
}

async function compare(tool,archive,root,names,exclude=[]){
  const child=cp.spawn(tool,['x','-so','-bd',...exclude.map(n=>'-x!'+n.replaceAll('/','\\')),archive],
    {stdio:['ignore','pipe','inherit'],windowsHide:true});
  const done=require('node:events').once(child,'close');
  let i=0,pos=0,file=Buffer.alloc(0);
  function advance(){
    while(pos===file.length&&i<names.length){
      file=fs.readFileSync(path.join(root,names[i++]));
      pos=0;
    }
  }
  let mismatch;
  for await(const chunk of child.stdout){
    if(mismatch)continue;
    for(let offset=0;offset<chunk.length;){
      advance();
      const n=Math.min(file.length-pos,chunk.length-offset);
      if(!n||!file.subarray(pos,pos+n).equals(chunk.subarray(offset,offset+n))){
        mismatch='Archive content mismatch at '+names[i-1];
        break;
      }
      pos+=n;
      offset+=n;
    }
  }
  assert.equal((await done)[0],0,'7-Zip extraction failed');
  if(mismatch)assert.fail(mismatch);
  advance();
  assert(i===names.length&&pos===file.length,'Truncated archive payload');
}
module.exports={zipFiles,compare};
