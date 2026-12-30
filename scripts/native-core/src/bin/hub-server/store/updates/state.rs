use super::*;

pub(super) fn installed(store: &V) -> impl Iterator<Item=&V> {
    rows(&store["apps"]).iter().filter(|a| !text(&a["id"]).is_empty()
        && !text(&a["storeSource"]["key"]).is_empty())
}

pub(super) fn entry<'a>(v: &'a mut V, id: &str) -> Result<&'a mut V, Fail> {
    let a = &mut v["apps"][id];
    if a.is_null() { *a = json!({"policy":"ask","skip":null,"available":null}); }
    if !a.is_object() { return Err(unavailable()); }
    Ok(a)
}

fn pending(a: &V) -> bool {
    let digest = &a["available"]["digest"];
    !text(digest).is_empty() && a["policy"] != "off" && &a["skip"] != digest
}

pub(in crate::store) fn eligible(a:&V,source:&V)->bool{
    a["policy"]=="auto"&&pending(a)&&a["available"]["key"]==source["key"]
        &&a["available"]["digest"]!=source["digest"]
}

pub(super) fn clear(a:&mut V) {
    if a["policy"]!="auto"||!pending(a) {
        if let Some(map)=a.as_object_mut(){map.remove("autoError");}
    }
}

fn fields(v: &V, keys: &str) -> V {
    if !v.is_object() { return V::Null; }
    let mut result = json!({});
    for name in keys.split_whitespace() {
        if let Some(item) = v.get(name).filter(|v| v.is_string() || v.is_boolean()) {
            result[name] = item.clone();
        }
    }
    result
}

pub(super) fn view(store: &V, data: &V) -> V {
    let mut count = 0;
    let apps: Vec<_> = installed(store).map(|app| {
        let id = text(&app["id"]);
        let src = &app["storeSource"];
        let a = &data["apps"][id];
        let policy = match text(&a["policy"]) { "auto"=>"auto", "off"=>"off", _=>"ask" };
        let pending = pending(a) && a["available"]["key"] == src["key"];
        let ask = pending && policy == "ask";
        if ask { count += 1; }
        json!({"id":id,"name":text(&app["name"]),"installed":text(&src["version"]),"key":src["key"],
            "policy":policy,"skip":a["skip"].as_str(),"pending":pending,"ask":ask,
            "available":fields(&a["available"],"digest version from key foundAt"),
            "lastUpdate":fields(&a["lastUpdate"],"at version digest restartRequired"),
            "autoError":fields(&a["autoError"],"at error")})
    }).collect();
    json!({"checkedAt":data["checkedAt"].as_str(),"error":data["error"].as_str(),"apps":apps,"pending":count})
}
