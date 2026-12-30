use super::*;
pub(super) fn parameters(name:&str)->Option<V>{
    let string=json!({"type":"string"});
    let (mut properties,required)=match name{
        "make_dir"=>(json!({"path":string}),json!(["path"])),
        "write_file"=>(json!({"path":string,"content":string}),json!(["path","content"])),
        "edit_file"=>(json!({"path":string,"old_text":string,"new_text":string}),json!(["path","old_text","new_text"])),
        "apply_patch"=>(json!({"patch":string}),json!(["patch"])),
        "delete_path"=>(json!({"path":string,"recursive":{"type":"boolean"}}),json!(["path"])),
        _=>return None,
    };
    properties["cwd"]=string;
    Some(json!({"type":"object","properties":properties,"required":required,"additionalProperties":false}))
}

pub(super) fn append(list:&mut Vec<V>){
    for name in ["edit_file","write_file","apply_patch","delete_path","make_dir"]{
        list.push(json!({"type":"function","function":{"name":name,
            "description":"Propose UTF-8 edits or additions under the main folder. Each file requires local approval. Deletion is nonrecursive.",
            "parameters":parameters(name)}}))
    }
}
