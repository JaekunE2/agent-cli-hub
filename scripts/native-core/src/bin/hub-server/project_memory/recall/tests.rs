use super::*;

#[tokio::test]
async fn optional_recall_timeout_keeps_the_prompt_sendable(){
    assert_eq!(LIMIT.available_permits(),3);
    let input="계속 입력할 수 있어야 합니다.";
    let start=std::time::Instant::now();
    let pending=tokio::spawn(std::future::pending());
    let memory=assemble(pending,std::future::ready(None)).await;
    assert_eq!(format!("{input}{memory}"),input);
    assert!(start.elapsed()>=Duration::from_millis(140));
    eprintln!("recall timeout {} ms, concurrency 3",start.elapsed().as_millis());
    let prompt=cut(&"테스트😀".repeat(6000),24000);
    assert_eq!(prompt.encode_utf16().count(),24000);
}

#[test]
fn repeated_rejection_and_change_follow_the_latest_decision(){
    let rows=vec![json!({"preview":"옵션 A는 다시 채택하기로 결정했습니다."}),
        json!({"preview":"옵션 A는 기각하기로 했습니다. 비용이 너무 큽니다."})];
    let hits=rank::project("옵션 다시 검토",&rows,"",&V::Null);
    assert_eq!(hits.len(),1);
    let (kind,_,old)=hits[0];
    assert_eq!(kind,"변경된 결정");
    assert!(text(&old.unwrap()["preview"]).contains("비용"));
    assert!(decisions::repeated("옵션","비용","옵션 다시 검토"));
    assert_ne!(decisions::topic("옵션 A는 채택"),decisions::topic("옵션 B는 기각"));
}
