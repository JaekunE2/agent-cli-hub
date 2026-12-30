use super::*;

fn event(s:&str)->Result<V> {
    let mut stream=Stream::default();
    for part in s.as_bytes().chunks(3){stream.push(part)?}
    stream.finish()
}

#[test]
fn chunked_events_keep_visible_order_and_usage() {
    let id="synthetic-stream";
    let guard=write::live::Guard::reserve(id.to_owned()).unwrap();
    assert!(write::live::Guard::reserve(id.to_owned()).is_err());
    let mut stream=Stream{id:id.to_owned(),..Stream::default()};
    let a=concat!(":keepalive\n",
        "data: {\"usageMetadata\":{\"totalTokenCount\":7,\"debug\":\"omit\"},\r\n",
        "data: \"candidates\":[{\"content\":{\"parts\":[{\"text\":\"첫🚀\"}]}}]}\r\n\r\n");
    for byte in a.as_bytes().chunks(1){stream.push(byte).unwrap()}
    let current=write::live::decorate(json!({"id":id})).unwrap();
    assert_eq!(current["partial"],"첫🚀");
    assert_eq!(current["usage"],json!({"totalTokenCount":7}));
    let b="data: {\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{\"parts\":[{\"text\":\"끝\"}]}}]}";
    stream.push(b.as_bytes()).unwrap();
    assert_eq!(stream.finish().unwrap()["parts"][0]["text"],"첫🚀끝");
    drop(guard);
    assert!(write::live::decorate(json!({"id":id})).unwrap()["partial"].is_null());
}

#[test]
fn reject_remote_errors_and_truncation() {
    for body in [
        "data: [DONE]\n\n",
        "data: invalid\n\n",
        "data: {\"error\":{\"code\":400}}\n\n",
        "data: {\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}\n\n",
        "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"unfinished\"}]}}]}",
        "data: {\"candidates\":[{\"finishReason\":\"MAX_TOKENS\",\"content\":{\"parts\":[{\"text\":\"unfinished\"}]}}]}",
        "data: {\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{\"parts\":[{\"thought\":true,\"text\":\"private\"}]}}]}",
    ] {assert!(event(body).is_err())}
    let mut stream=Stream{total:MAX,..Stream::default()};
    assert!(stream.push(b"x").is_err());
}
