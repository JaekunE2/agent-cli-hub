const path=require('node:path');
const crypto=require('node:crypto');
const modules=path.resolve(__dirname,'../node_modules/.office-editors/node_modules');
const diskCacheDir=path.resolve(__dirname,'../data/.office-cache');
const cache=new Map();
const fs=require('node:fs');
let version;
function refresh(){
  const pkg=path.resolve(__dirname,'../package.json');
  let pkgSig='';
  try{const st=fs.statSync(pkg);pkgSig=st.size+':'+st.mtimeMs}catch{}
  const current=pkgSig+'|'+fs.readdirSync(__dirname).filter(n=>/\.(m?js|css)$/.test(n))
    .map(n=>n+fs.statSync(path.join(__dirname,n)).mtimeMs).join('|');
  if(current!==version){cache.clear();version=current}
}
function diskCachePath(kind){
  const hash=crypto.createHash('sha1').update(kind+'|'+version).digest('hex').slice(0,16);
  return path.join(diskCacheDir,`${kind}-${hash}.js`);
}
function saveDiskCache(kind,file,buf){
  try{
    fs.mkdirSync(diskCacheDir,{recursive:true});
    const tmp=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,buf);
    fs.renameSync(tmp,file);
    const keep=path.basename(file);
    for(const name of fs.readdirSync(diskCacheDir)){
      if(name.startsWith(kind+'-')&&name.endsWith('.js')&&name!==keep){
        try{fs.unlinkSync(path.join(diskCacheDir,name))}catch{}
      }
    }
  }catch{}
}
module.exports=function build(kind,{fresh=false}={}){
  refresh();
  if(!fresh&&cache.has(kind))return cache.get(kind);
  const diskFile=diskCachePath(kind);
  const sheet=kind==='sheet',hangul=kind==='hwp';
  const pkg='@'+kind+'-editor.dev/';
  const compile=()=>require('esbuild').build({
    absWorkingDir:__dirname,entryPoints:[kind==='wiki-pdf'?'wiki-pdf.js':sheet?'editor.js':kind==='convert'?'convert.js':'document.js'],
    write:false,bundle:true,minify:true,outdir:'dist',legalComments:'inline',
    format:sheet?'iife':'esm',
    plugins:kind==='pptx'?[{name:'local-pptx-assets',setup(build){
      build.onLoad({filter:/editor\.dev[\\/](fonts|core)[\\/]dist[\\/].*\.m?js$/},async({path:file})=>{
        const code=await require('node:fs/promises').readFile(file,'utf8');
        if(!code.includes('import.meta.url'))return;
        return {contents:code.replace(/new URL\("((?:\.\.\/assets\/[^"]+|harfbuzz\.wasm))",\s*import\.meta\.url\)/g,
          (_,name)=>'new URL(require('+JSON.stringify(name==='harfbuzz.wasm'?'./'+name:name)+'))')};
      });
    }}]:kind!=='docx'?[]:[{name:'local-font-engine',setup(build){
      build.onLoad({filter:/harfbuzzjs[\\/]dist[\\/]index\.mjs$/},async({path})=>{
        const code=await require('node:fs/promises').readFile(path,'utf8');
        return {contents:"import wasm from './harfbuzz.wasm';\n"+code.replace('await createHarfBuzz()','await createHarfBuzz({wasmBinary:wasm})')};
      });
    }}],
    external:['module'],
    nodePaths:sheet?[]:[modules],
    alias:!['docx','pptx'].includes(kind)?{}:{
      react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom'),
      'hub-editor':pkg+'react','hub-style':pkg+'react/styles.css'
    },
    define:{'process.env.NODE_ENV':'"production"',HANGUL:String(hangul),DIAGRAM:String(kind==='mmd'),PDF_TOOL:String(kind==='pdf'),DATA:String(kind==='data'),DATABASE:String(kind==='database'),ARCHIVE:String(kind==='archive')},
    loader:{'.svg':'dataurl','.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl','.otf':'dataurl','.wasm':kind==='pptx'?'dataurl':'binary','.png':'dataurl'},
    logLevel:'silent'
  }).then(({outputFiles})=>{
    const js=outputFiles.find(f=>f.path.endsWith('.js')).contents;
    const css=outputFiles.find(f=>f.path.endsWith('.css'))?.text;
    const out=!css||sheet?Buffer.from(js):Buffer.concat([Buffer.from('document.head.appendChild(document.createElement("style")).textContent='+JSON.stringify(css)+';\n'),js]);
    if(!fresh)saveDiskCache(kind,diskFile,out);
    return out;
  });
  if(fresh)return compile();
  const task=fs.promises.readFile(diskFile).catch(compile).catch(e=>{cache.delete(kind);throw e});
  cache.set(kind,task);
  return task;
};
