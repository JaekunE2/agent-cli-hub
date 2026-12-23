// Static anchors supplement the rendered examples. Do not include values, text, or application data.
const fs=require('node:fs'),path=require('node:path')
module.exports=function source(){
 const root=path.resolve(__dirname,'../../..'),out=[]
 for(const sub of ['hub/public','hub/plugins','apps/ai-relay']){
   function walk(dir){
     for(const f of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
       if(/^(?:node_modules|\.|dist|build|vendor|data|logs|uploads|coverage|tests|fixtures)/.test(f.name))continue
       const file=dir+'/'+f.name
       if(f.isDirectory()){walk(file);continue}
       if(!f.isFile()||!/\.(html|m?js)$/.test(file)||/(?:test|\.min|sakuga-(?:core|controls|preview))\./.test(f.name))continue
       const lines=fs.readFileSync(path.join(root,file),'utf8').split('\n')
       const tags=/<(sakuga-[\w-]+|button|label|select|textarea|input|output|progress|meter|dialog|nav|table|summary|details|fieldset|section|article|form|header|footer|aside|h[1-6]|kbd|pre|code|a|ul|ol|li|div|span)\b([^<>]{0,650})>|createElement\(\s*['"\x60]([a-z][\w-]*)['"\x60]\s*\)/gi
       lines.forEach((line,i)=>{
         for(const m of line.matchAll(tags)){
           const tag=(m[1]||m[3]).toLowerCase()
           if(/^(script|style|link|meta|option|br|path|svg)$/.test(tag))continue
           const attrs=m[2]||'',get=k=>attrs.match(new RegExp('\\s'+k+'=["\\x27]([\\w -]+)'))?.[1]?.trim()||''
           const cls=get('class'),id=get('id'),role=get('role'),data=attrs.match(/\s(data-[\w-]+)/)?.[1]
           if(['span','div'].includes(tag)&&!role&&!cls&&!id&&!data&&!m[3])continue
           const selector=tag+(id?'#'+id:'')+(cls?'.'+cls.split(/\s+/).join('.'):'')+(role?'[role='+role+']':'')+(data?'['+data+']':'')
           out.push([tag,selector,file,i+1])
         }
       })
     }
   }
   walk(sub)
 }
 return out
}
