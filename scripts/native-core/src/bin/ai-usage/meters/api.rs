use super::*;
pub fn gemini(data:&V,en:bool)->V{
    let count=rows(&data["models"]).iter().filter(|m|rows(&m["supportedGenerationMethods"]).iter().any(|v|v=="generateContent")).count();
    json!({"plan":lang(en,"API 키","API key"),"meters":[{"name":lang(en,"키 상태","Key status"),"usedPercent":null,
        "detail":lang(en,&format!("유효함 · 사용 가능한 모델 {count}개"),&format!("Valid · {count} available models"))}],
        "notes":[lang(en,"남은 할당량은 aistudio.google.com의 Usage 페이지에서 확인하세요","Check remaining quota on the Usage page at aistudio.google.com")]})
}
pub fn meshy(data:&V,a:&V,en:bool)->Result<V>{
    let balance=num(&data["balance"]).ok_or("missing Meshy balance")?;
    let monthly=num(&a["monthlyCredits"]).filter(|&n|n>0.);
    let plan=monthly.map(|n|lang(en,&format!("월 {} 크레딧",grouped(n)),&format!("{} monthly credits",grouped(n))))
        .unwrap_or_else(||lang(en,"API 키","API key"));
    let mut detail=lang(en,&format!("잔여 {} 크레딧",grouped(balance)),&format!("{} credits remaining",grouped(balance)));
    if let Some(n)=monthly{detail+=&format!(" / {} {}",lang(en,"월","monthly"),grouped(n))}
    let notes=if monthly.is_some(){vec![]}else{vec![lang(en,"월 제공 크레딧(monthlyCredits)을 넣으면 사용률(%)도 표시됩니다","Set monthlyCredits to show percentage used")]};
    Ok(json!({"plan":plan,"meters":[{"name":lang(en,"크레딧","Credits"),"detail":detail,
        "usedPercent":monthly.map(|n|pct((1.-balance/n)*100.))}],"notes":notes}))
}
pub fn cost(total:f64,currency:&str,budget:Option<f64>,next:String,en:bool)->V{
    let mut detail=if currency=="usd"{format!("${total:.2}")}else{format!("{total:.2} {currency}")};
    let mut name=lang(en,"이번 달 지출","Monthly spend");
    if let Some(max)=budget{
        name+=&lang(en," (예산 대비)"," (vs budget)");
        detail+=&format!(" / ${max:.2}")
    }else{detail+=&lang(en," (monthlyBudget을 설정하면 잔여율 표시)"," (set monthlyBudget to see remaining percentage)")}
    json!({"plan":"API","meters":[{"name":name,"usedPercent":budget.map(|max|pct(total/max*100.)),
        "resetsAt":next,"detail":detail}],"billing":{"label":lang(en,"지출 집계 초기화","Spending reset"),"at":next},
        "notes":[lang(en,"비용 데이터는 수 시간 지연될 수 있습니다","Costs may be delayed by several hours")]})
}
