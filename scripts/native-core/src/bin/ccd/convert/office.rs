use super::*;
#[path="../../convert/documents/mod.rs"]
mod docs;
pub(super) fn run(a:&Args)->Result<V>{
    let files=a.words.get(2..).unwrap_or_default();
    let id=a.pos(1);
    if id.is_empty()||id=="list"{
        let list=docs::list(files);
        return Ok(json!({"tools":list,"engines":["catalog filee|jelly [search] [offset]","jelly ID [files...] [--steps JSON] [--out NEW_FILE]"],
            "usage":"ccd convert TOOL INPUT... --out NEW_FILE [--pages 1,3-5] | targets INPUT | filee INPUT --to FORMAT --out NEW_FILE"}))
    }
    if files.len()>40||files.is_empty()||!a.has("out")||a.has("to")||a.has("steps")||a.has("input")||
        (id=="pdf-extract")!=a.has("pages"){return Err(BAD)}
    let mut left=if id.starts_with("pdf-")||matches!(id,"images-pdf"|"zip"){32<<20}else{8<<20};
    let mut src=Vec::new();
    for f in files{
        let bytes=read_output(&cli::path(f)?,left)?;
        left-=bytes.len();src.push(bytes)
    }
    let (ext,out)=docs::run(id,files,src,a.get("pages"))?;
    cli::save(a,id,ext,&out)
}
