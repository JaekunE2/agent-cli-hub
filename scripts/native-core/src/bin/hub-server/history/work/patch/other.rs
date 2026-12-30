use super::*;
pub(in crate::history::work) fn read(e:&V,agent:&str,path:&str,id:&str,start:u64)->Option<String>{
    match agent{
        "codex"=>{
            let p=&e["payload"];
            let item=&p["item"];
            if p["type"]=="item_completed"&&item["type"]=="McpToolCall"{
                let (file,diff)=gem(item)?;
                return (item["id"]==id&&file==path).then_some(diff)
            }
            let c=codex(e)?;
            if c["call_id"].as_str().or_else(||c["id"].as_str())?!=id{return None}
            let v=c["changes"].get(path)?;
            if let Some(s)=v["unified_diff"].as_str(){return (!s.is_empty()).then(||s.into())}
            match text(&v["type"]){
                "add"|"delete"=>Some(whole(v["content"].as_str()?,v["type"]=="add")),
                _=>None,
            }
        }
        "agy"=>{
            let tool=e["tool_calls"].get(id.parse::<usize>().ok()?)?;
            let args=&tool["args"];
            if e["type"]!="PLANNER_RESPONSE"||args["Path"]!=path{return None}
            if tool["name"]=="write_file"{return Some(whole(args["Content"].as_str()?,true))}
            if tool["name"]!="edit_file"{return None}
            let a=lines(args["Target"].as_str()?);
            let b=lines(args["Replacement"].as_str()?);
            Some(format!("@@ -{start},{} +{start},{} @@\n-{}\n+{}",a.len(),b.len(),a.join("\n-"),b.join("\n+")))
        }
        "claude"=>{
            let r=&e["toolUseResult"];
            if r["filePath"].is_string()&&r["filePath"]!=path||!rows(&e["message"]["content"]).iter().any(|v|
                v["type"]=="tool_result"&&v["tool_use_id"]==id&&v["is_error"]!=true){return None}
            let hunks=rows(&r["structuredPatch"]);
            if hunks.is_empty(){return (r["type"]=="create").then(||whole(text(&r["content"]),true)).filter(|_|r["content"].is_string())}
            let mut out=Vec::new();
            for h in hunks{
                out.push(format!("@@ -{},{} +{},{} @@",h["oldStart"].as_u64()?,h["oldLines"].as_u64()?,
                    h["newStart"].as_u64()?,h["newLines"].as_u64()?));
                for line in h["lines"].as_array()?{out.push(line.as_str()?.to_owned())}
            }
            Some(out.join("\n"))
        }
        _=>None
    }
}
