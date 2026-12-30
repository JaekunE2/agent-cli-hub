use super::*;
fn link(file:&str)->String{
    format!(r##"<a href="#proof-{}"><code>{}</code></a>"##,graph::id(file),escape(file))
}
pub(super) fn make(g:&graph::Graph)->String{
    let mut out=String::new();
    for (i,a) in g.groups.iter().enumerate(){
        for (j,b) in g.groups.iter().enumerate(){
            let Some(list)=g.edges.get(&(i,j))else{continue};
            out+=&format!(r#"<details id="links-{}-{}"><summary>{} → {} · {}</summary><ul>"#,a.id,b.id,a.title,b.title,list.len());
            for edge in list{
                let name=if s(&edge["label"]).is_empty(){s(&edge["kind"])}else{s(&edge["label"])};
                out+=&format!(r#"<li>{} → {} <span class="muted">({})</span></li>"#,link(s(&edge["from"])),link(s(&edge["to"])),escape(name));
            }
            out+="</ul></details>";
        }
    }
    let (title,files,open)=if g.en{("Source evidence","Files","Open source")}else{("코드 근거","파일","원본 코드 열기")};
    out+=&format!("<h2>{title}</h2>");
    for group in &g.groups{
        out+=&format!(r#"<details id="files-{}"><summary>{} · {files} {}</summary>"#,group.id,group.title,group.files.len());
        for file in &group.files{
            let data=graph::details(file);
            let id=s(&data["id"]);
            out+=&format!(r#"<section id="proof-{id}"><code>{}:{}</code> <button type="button" data-source="{id}" hidden>{open}</button>"#,escape(s(&data["path"])),data["line"]);
            let list=rows(&data["details"]);
            if !list.is_empty(){
                out+="<ul>";
                for row in list{out+=&format!("<li><code>{} · L{}</code></li>",escape(s(&row["text"])),row["line"])}
                out+="</ul>"
            }
            out+="</section>"
        }
        out+="</details>"
    }
    out
}
