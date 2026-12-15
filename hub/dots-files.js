'use strict';
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');

module.exports=async function withFiles(files,send){
  if(files===undefined)return send([]);
  const bad=()=>({ok:false,err:'첨부 형식, 이름 또는 크기를 확인하세요. 최대 10개, 합계 20MB입니다.'});
  if(!Array.isArray(files)||!files.length||files.length>10)return bad();
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'relay-dots-'));
  const args=[];
  let size=0;
  try{
    for(const [i,f] of files.entries()){
      if(!f||typeof f.name!=='string'||!f.name.trim()||f.name.length>180||
        /[\\/:*?"<>|\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(f.name)||
        typeof f.buffer!=='string'||!f.buffer||f.buffer.length>27962028)return bad();
      const data=Buffer.from(f.buffer,'base64');
      size+=data.length;
      if(size>20*1024*1024||data.length!==f.size||data.toString('base64')!==f.buffer)return bad();
      const folder=path.join(dir,String(i));
      await fs.mkdir(folder);
      const file=path.join(folder,f.name);
      await fs.writeFile(file,data,{flag:'wx',mode:0o600});
      args.push('--attach',file,'--attach-sha256',createHash('sha256').update(data).digest('hex'));
    }
    return await send(args);
  }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:3});}
};
