use super::*;
pub fn make(slug:&str,title:&str,desc:&str,actions:&[String],refs:&[String],answer:&str)->V{
    let header=desc.replace(':'," ");
    let mut content=format!("---\nname: {slug}\ndescription: {header}\n---\n\n# {title}\n\n## 언제 쓰나\n- {desc}\n\n## 절차\n");
    if actions.is_empty(){content.push_str("1. 작업 목표와 대상 범위를 확인합니다.\n")}
    for (i,s) in actions.iter().enumerate(){content.push_str(&format!("{}. {s}\n",i+1))}
    if !refs.is_empty(){
        content.push_str("\n## 주요 참고 파일\n");
        for p in refs{content.push_str(&format!("- \x60{p}\x60\n"))}
    }
    content.push_str("\n## 검증 기준\n- 수정한 파일의 구문 검사 및 관련 테스트 통과 확인\n- 기존 기능 회귀 및 민감 정보 노출 없음 확인\n");
    if !answer.is_empty(){content.push_str(&format!("\n## 참고 메모 (최근 완료 요약)\n> {answer}\n"))}
    json!({"ok":true,"name":title,"slug":slug,"description":desc,"content":content,
        "stepCount":actions.len(),"fileCount":refs.len()})
}
