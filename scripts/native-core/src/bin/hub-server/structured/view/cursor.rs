use super::*;

// Browser offsets are UTF-16 code units. A split surrogate resets the cursor.
fn tail(s: &str, offset: usize) -> Option<&str> {
    let mut units = 0;
    for (i,c) in s.char_indices() {
        if offset == units {return Some(&s[i..])}
        units += c.len_utf16();
    }
    (units == offset).then_some("")
}
mod suffix;
mod lists;
pub fn slice(c: &V,q: &Params,state:Option<&runtime::Live>,mut v: V) -> V {
    let partial=state.map_or("",|s|s.partial.as_str());
    if !q.contains_key("after") {
        lists::append(c,state,&mut v,true,true,true);
        v["messages"] = c["messages"].clone();
        v["partial"] = json!(partial);
        return v
    }
    let prompt=v.as_object_mut().and_then(|map|map.remove("prompt")).unwrap_or(V::Null);
    let val = |k: &str| q.get(k).map_or("",String::as_str);
    let number = |k: &str| val(k).parse::<usize>().ok();
    let messages = rows(&c["messages"]);
    let after = number("after");
    let from = after.filter(|&n| n <= messages.len()).unwrap_or(0);
    let same = after == Some(messages.len());
    let offset = number("offset");
    let rest = offset.filter(|_|same).and_then(|n|suffix::read(partial,state.map_or(0,|s|s.units),n));
    let settings = number("settingsRevision").unwrap_or(0) as u64 != num(&v["settingsRevision"]);
    let tools = number("toolSeq").unwrap_or(0) as u64 != num(&v["toolSeq"]);
    let queue = !lists::same_queue(c,val("queue"));
    let changed_prompt = val("prompt") != text(&prompt["id"]);
    v["changed"] = json!(!same || rest != Some("") || val("status") != text(&v["status"]) ||
        val("phase") != text(&v["phase"]) || settings || tools || queue || changed_prompt);
    let compact=val("compact")=="1";
    if compact{v["compact"]=json!(1)}
    lists::append(c,state,&mut v,!compact||settings,!compact||tools||!same,!compact||queue);
    v["messagesFrom"] = json!(from);
    v["messages"] = json!(&messages[from..]);
    if c["agent"]!="local" && Some(from)==after && v["messages"][0]["role"]=="assistant" {
        if let Some(n) = offset.filter(|&n|n>0) {
            if let Some(s) = tail(text(&v["messages"][0]["text"]),n) {
                v["messages"][0]["text"] = json!(s);
                v["completedFrom"] = json!(n);
            }
        }
    }
    v["partialFrom"] = json!(offset.filter(|_|rest.is_some()).unwrap_or(0));
    v["partial"] = json!(rest.unwrap_or(partial));
    if changed_prompt { v["prompt"] = prompt; }
    v
}
