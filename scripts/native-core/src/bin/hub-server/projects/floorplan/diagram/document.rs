use super::*;
mod sections;
pub(super) fn make(g:&graph::Graph,title:&str,svg:&str,target:&scope::Target,at:i64)->String{
    let count=g.edges.values().map(Vec::len).sum::<usize>();
    let at=chrono::DateTime::from_timestamp_millis(at).map(|v|v.to_rfc3339()).unwrap_or_default();
    let (lang,files,links,fit,zoom,info)=if g.en{
        ("en","Scanned files","Detected links","Fit","Zoom in",if count>0{"Rows link to columns. Select a count to see file connections."}else{"No local connections were found within the scan scope."})
    }else{
        ("ko","스캔한 파일","탐지된 연결","화면에 맞춤","확대",if count>0{"행에서 열로 연결됩니다. 숫자를 누르면 파일별 연결이 열립니다."}else{"분석 범위에서 확인된 로컬 연결이 없습니다."})
    };
    let mut rev=target.rev.clone();
    let mut dirty=false;
    if rev.is_empty(){
        let cwd=&target.display;
        if git(cwd,&["rev-parse","--show-toplevel"]).is_some_and(|v|Path::new(v.trim_end())==target.dir){
            rev=crate::projects::git::head(cwd).unwrap_or_default();
            dirty=!edit::run::review::integrate::repository::clean(cwd)
        }
    }
    let revision=if rev.is_empty(){String::new()}else{
        let key=match (g.en,dirty){
            (true,true)=>"Base commit · working tree changes included",(true,false)=>"Source commit",
            (false,true)=>"기준 커밋 · 작업 폴더 변경 포함",_=>"소스 커밋"
        };
        format!(" · {key} <code>{rev}</code>")
    };
    let title=format!("{title} · {}",label(g.en));
    format!(r#"<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><style>{}</style></head><body><header><h1>{title}</h1><p>{files} {} · {links} {count} · <time datetime="{at}">{at}</time>{revision}</p><p>{info}</p></header>
<nav><button type="button" data-fit disabled aria-pressed="true">{fit}</button><button type="button" data-zoom disabled aria-pressed="false">{zoom}</button></nav>
<div class="viewport">{svg}</div>{}{}</body></html>"#,include_str!("document.css"),g.count,sections::make(g),include_str!("controls.html"))
}
