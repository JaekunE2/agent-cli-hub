use super::*;
use super::super::inspect::settings as schema;

pub(super) fn normalize(list:&V)->Result<Vec<V>,Fail>{
    schema::validate(list).map_err(|e|bad(&e))?;
    let mut fields=Vec::new();
    for s in rows(list).iter().take(40){
        let key=text(&s["key"]).trim();
        let kind=match text(&s["type"]){
            t@("path"|"url"|"number"|"secret"|"bool"|"select"|"cli-account")=>t,
            _=>"text"
        };
        let mut item=json!({
            "key":key,"type":kind,"default":schema::default_value(&s["default"]),
            "label":val(&s["label"],key).chars().take(120).collect::<String>(),
            "description":text(&s["description"]).chars().take(500).collect::<String>(),
            "required":s["required"]==true
        });
        if kind=="select"{
            item["options"]=V::Array(rows(&s["options"]).iter().take(40).map(|o|{
                let value=text(&o["value"]).trim();
                json!({"value":value,"label":val(&o["label"],value).chars().take(120).collect::<String>()})
            }).collect())
        }
        if kind=="cli-account"{item["cliSetting"]=s["cliSetting"].clone()}
        fields.push(item);
    }
    Ok(fields)
}
