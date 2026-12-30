use super::*;
pub(super) fn set(v:&mut V){
    let names=s(&v["name"]).split('.').next().unwrap_or_default();
    let entry=matches!(names,"server"|"index"|"app"|"main");
    let kind=s(&v["layer"]);
    let control=matches!(kind,"test"|"config");
    let score=(rows(&v["importedBy"]).len()*6+rows(&v["endpoints"]).len()*4+
        rows(&v["calls"]).len().min(10)+(rows(&v["imports"]).len()*3).div_ceil(2).min(10)+
        usize::from(entry)*8+match kind{"api"=>5,"ui"=>3,_=>0}).saturating_sub(usize::from(control)*10);
    v["importanceScore"]=json!(score);
    v["importance"]=json!(if !control&&score>=16{"core"}else if score>=7{"major"}else{"support"});
}
pub(super) fn parts(items:&[V])->Vec<V>{
    let meta=[("ui","화면 · UI 레이어","브라우저 화면, 컴포넌트, 스타일"),
        ("api","서버 · API 게이트웨이","HTTP 엔드포인트, 웹소켓, 라우팅"),
        ("service","비즈니스 로직 · 코어 모듈","에이전트 제어, 스캐너, 유틸리티"),
        ("data","데이터 · 저장소","저장소, 데이터베이스, 상태 영속화"),
        ("test","테스트 · 검증","단위 및 통합 테스트"),
        ("config","설정 · 문서","패키지 정보와 프로젝트 설정")];
    meta.into_iter().filter_map(|(id,title,desc)|{
        let group=items.iter().filter(|n|n["layer"]==id||id=="config"&&n["layer"]=="docs").collect::<Vec<_>>();
        if group.is_empty(){return None}
        let count=|k:&str|group.iter().map(|v|rows(&v[k]).len()).sum::<usize>();
        Some(json!({"id":id,"title":title,"desc":desc,"fileCount":group.len(),
            "lineCount":group.iter().filter_map(|v|v["lines"].as_u64()).sum::<u64>(),
            "epCount":count("endpoints"),"callCount":count("calls"),
            "issueCount":group.iter().filter(|v|v["hasIssue"]==true).count(),
            "files":group.iter().take(40).map(|v|&v["id"]).collect::<Vec<_>>()}))
    }).collect()
}
