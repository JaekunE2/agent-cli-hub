use super::*;
pub(super) fn extend(v:&mut Vec<V>){
    if !settings::load().is_ok_and(|c|c["sessions"]!="off"){return}
    for (name,desc,keys,req) in [
        ("list_sessions","List only explicitly shared or owned agent sessions.","",""),
        ("open_session","Request a new agent session. Wait for user approval if prompted.","prompt title task","prompt"),
        ("read_session","Read recent messages from an authorized session.","term screen n","term"),
        ("send_session","Queue text for an authorized session that is not waiting for user input.","term text","term text"),
        ("stop_session","Stop the current turn in a Pickle-owned session.","term","term"),
        ("close_session","Close an idle Pickle-owned session.","term","term"),
        ("handoff_to_gpt","Submit remaining user-authorized work to the handoff queue.","remaining title notes task done routines device","remaining"),
        ("get_handoff","Read the status of one handoff or list handoffs.","id",""),
    ]{
        let mut properties=json!({});
        for key in keys.split_whitespace(){
            properties[key]=match key{
                "remaining"|"done"|"routines"=>json!({"type":"array","items":{"type":"string"},"maxItems":50}),
                "n"=>json!({"type":"integer","minimum":1,"maximum":20}),
                "screen"=>json!({"type":"boolean"}),
                _=>json!({"type":"string"})
            }
        }
        let required:Vec<_>=req.split_whitespace().collect();
        v.push(json!({"name":name,"description":desc,"inputSchema":{"type":"object","properties":properties,"required":required}}))
    }
}
