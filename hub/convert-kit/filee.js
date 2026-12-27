'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {execFile}=require('node:child_process');
const run=require('node:util').promisify(execFile);
const max=128*1024*1024;
const cache=new Map();
async function cli(root,args){
  const exe=path.join(root,'engine/filee-cli.exe');
  const {stdout}=await run(exe,[...args,'--json'],{windowsHide:true,cwd:path.dirname(exe),maxBuffer:4194304});
  return JSON.parse(stdout);
}
function formats(root,id){
  if(!cache.has(id))cache.set(id,cli(root,id?['formats',id]:['formats']).catch(e=>{cache.delete(id);throw e}));
  return cache.get(id);
}
async function convert(root,req,ext,target){
  const {formats:list}=await formats(root,'');
  const source=list.find(f=>f.extensions.includes(ext));
  if(!source||!list.some(f=>f.id===target&&f.writable))throw Error();
  const {targets}=await formats(root,source.id);
  if(!targets.includes(target))throw Error();
  const parts=[];
  let size=0;
  for await(const part of req){
    if((size+=part.length)>max)throw Error();
    parts.push(part);
  }
  if(!size)throw Error();
  const work=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'hub-filee-'));
  try{
    const src=path.join(work,'input.'+ext),out=path.join(work,'result');
    await fs.mkdir(out);
    await fs.writeFile(src,Buffer.concat(parts));
    const data=await cli(root,['convert',src,'--to',target,'--output',out,'--quiet']);
    const outputs=data.files[0].outputs;
    if(!outputs.length||outputs.length>500)throw Error();
    const files=Object.create(null);
    let total=0;
    for(const name of outputs){
      const file=await fs.realpath(name);
      if(!file.startsWith(await fs.realpath(out)+path.sep))throw Error();
      const stat=await fs.stat(file);
      if(!stat.isFile()||(total+=stat.size)>max)throw Error();
      const bytes=await fs.readFile(file);
      if(outputs.length===1)return {bytes,ext:path.extname(file).slice(1)};
      files[path.relative(out,file).split(path.sep).join('/')]=bytes;
    }
    const {zipSync}=require(require.resolve('fflate',{paths:[__dirname,path.resolve(__dirname,'../node_modules/.office-editors')]}));
    return {bytes:zipSync(files,{level:0}),ext:'zip'};
  }finally{await fs.rm(work,{recursive:true,force:true,maxRetries:2})}
}
module.exports={formats,convert};
