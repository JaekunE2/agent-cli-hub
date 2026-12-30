use super::*;
pub(super) fn make(d:&build::Draft)->V{
    let mut fields=json!({
        "title":{"type":"string","minLength":1,"maxLength":240},
        "detail":{"type":"string","maxLength":1800},
        "kind":{"type":"string","enum":["plan","dev","test","review","ops"]},
        "after":{"type":"array","items":{"type":"integer","minimum":1}},
        "writePaths":{"type":"array","maxItems":24,"items":{"type":"string","minLength":1,"maxLength":240}}
    });
    if d.size=="detailed"{
        fields["checks"]=json!({"type":"array","minItems":1,"maxItems":12,
            "items":{"type":"string","minLength":1,"maxLength":240}});
    }
    if !d.options.is_empty(){
        fields["execution"]=json!({"type":"string","enum":d.options});
        fields["selectionReason"]=json!({"type":"string","minLength":1,"maxLength":200});
    }
    if d.review{fields["existingTaskId"]=json!({"type":"string"})}
    let keys:Vec<_>=fields.as_object().unwrap().keys().collect();
    json!({"type":"object","required":["tasks"],"additionalProperties":false,
        "properties":{"tasks":{"type":"array","minItems":if d.parent.is_object(){2}else{1},"maxItems":d.max(),
            "items":{"type":"object","additionalProperties":false,"required":keys,"properties":fields}}}})
}
