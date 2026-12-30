use super::*;
mod other;
pub(super) fn gem(item:&V)->Option<(&str,String)>{
    if item["type"]!="McpToolCall"||item["server"]!="GemLatch"||item["tool"]!="safe_patch"||
        item["status"]!="completed"||item["result"]["isError"]==true||!valid(text(&item["id"])){return None}
    let src=item["result"]["content"][0]["text"].as_str()?.strip_prefix("[SNAPSHOT] ")?;
    let (_,diff)=src.split_once('\n')?;
    let diff=diff.replace("\r\n","\n");
    let (name,body)=diff.strip_prefix("--- a/")?.split_once('\n')?;
    let patch=body.strip_prefix("+++ b/")?.strip_prefix(name)?.strip_prefix('\n')?;
    let edits=rows(&item["arguments"]["edits"]);
    let file=edits.first()?["path"].as_str()?;
    (valid(name)&&patch.starts_with("@@ ")&&edits.iter().all(|v|v["path"]==name)).then(||(file,patch.into()))
}
pub(super) fn codex(e:&V)->Option<&V>{
    if e["type"]!="event_msg"{return None}
    let p=&e["payload"];
    let item=&p["item"];
    if p["type"]=="patch_apply_end"&&p["success"]==true{return Some(p)}
    (p["type"]=="item_completed"&&item["type"]=="FileChange"&&text(&item["status"]).eq_ignore_ascii_case("completed")).then_some(item)
}
fn lines(s:&str)->Vec<&str>{s.strip_suffix('\n').unwrap_or(s).split('\n').collect()}
fn whole(s:&str,add:bool)->String{
    let body=lines(s);
    let n=body.len();
    let mut out=if add{format!("@@ -0,0 +1,{n} @@")}else{format!("@@ -1,{n} +0,0 @@")};
    for line in body{out.push('\n');out.push(if add{'+'}else{'-'});out.push_str(line)}
    out
}
pub(super) fn stats(patch:&str)->Stats{
    let (mut add,mut del,mut hunk)=(0,0,false);
    for line in patch.lines(){
        if line.starts_with("@@"){hunk=true}
        else if line.starts_with("diff --git "){hunk=false}
        else if line.starts_with('+')&&(hunk||!line.starts_with("+++ ")){add+=1}
        else if line.starts_with('-')&&(hunk||!line.starts_with("--- ")){del+=1}
    }
    (add,del)
}
pub(super) use other::read;
