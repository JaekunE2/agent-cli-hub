use super::*;
pub(super) fn output()->V{
    let s=json!({"type":"string"});
    let properties=json!({
        "action":{"type":"string","enum":["tap","key","text","swipe","wait","done","blocked"]},
        "risk":{"type":"string","enum":["none","payment","transfer","delete","send","credential","unclear"]},
        "i":{"type":"integer"},"label":s,"key":s,"text":s,"dir":s,"answer":s
    });
    let fields=properties.as_object().unwrap().keys().collect::<Vec<_>>();
    json!({"type":"object","properties":properties,"additionalProperties":false,"required":fields})
}
