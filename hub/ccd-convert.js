const fs=require('node:fs/promises'),path=require('node:path');
const {parseArgs}=require('node:util');
const {available,run}=require('./office/artifact-tools');
const filee=require('./convert-kit/filee');
const root=path.join(process.env.LOCALAPPDATA||__dirname,'AgentCliHub/Converters/47c7a5e3-24202e24');

async function convert(args){
  const {positionals:[id,...paths],values:v}=parseArgs({args,allowPositionals:true,
    options:{out:{type:'string'},pages:{type:'string'},to:{type:'string'},steps:{type:'string'},input:{type:'string'}}});
  if(id==='catalog')return require('./convert-kit/catalog').catalog(root,paths);
  if(id==='jelly')return require('./convert-kit/jelly-cli')(root,paths,v);
  if(!id||id==='list')return {tools:available(paths.map(name=>({name}))),
    engines:['catalog filee|jelly [search] [offset]','jelly ID [files...] [--steps JSON] [--out NEW_FILE]'],
    usage:'ccd convert TOOL INPUT... --out NEW_FILE [--pages 1,3-5] | targets INPUT | filee INPUT --to FORMAT --out NEW_FILE'};
  if(!paths.length||paths.length>40)throw Error('파일 1~40개를 지정하세요.');
  let ext=path.extname(paths[0]).slice(1).toLowerCase();
  if(id==='targets'||id==='filee'){
    const name=path.basename(paths[0]).toLowerCase();
    const {formats}=await filee.formats(root,'');
    ext=formats.flatMap(f=>f.extensions).find(e=>e.includes('.')&&name.endsWith('.'+e))||ext;
  }
  if(id==='targets'){
    const src=(await filee.formats(root,'')).formats.find(f=>f.extensions.includes(ext));
    return src?filee.formats(root,src.id):{targets:[]};
  }
  if(!v.out||!!v.pages!==(id==='pdf-extract')||!!v.to!==(id==='filee'))throw Error('옵션을 확인하세요. ccd convert list');
  const engine=id==='filee';
  if(engine&&paths.length!==1)throw Error('Filee 입력은 1개입니다.');
  let total=0;
  const files=[];
  for(const name of paths){
    const st=await fs.stat(name);
    if(!st.isFile()||(total+=st.size)>(engine?128:32)*1048576)throw Error('파일 크기 또는 경로를 확인하세요.');
    files.push(new File([await fs.readFile(name)],path.basename(name)));
  }
  const result=engine?await filee.convert(root,files[0].stream(),ext,v.to):await run(id,files,v.pages);
  if(path.extname(v.out).toLowerCase()!=='.'+result.ext)throw Error('출력 확장자는 .'+result.ext+' 입니다.');
  const bytes=result.bytes||new Uint8Array(await result.blob.arrayBuffer());
  await fs.writeFile(v.out,bytes,{flag:'wx'});
  return {tool:id,path:path.resolve(v.out),bytes:bytes.length};
}
module.exports=async args=>{
  try{console.log(JSON.stringify(await convert(args)))}
  catch(e){console.log(JSON.stringify({error:e.message}));process.exitCode=1}
};
