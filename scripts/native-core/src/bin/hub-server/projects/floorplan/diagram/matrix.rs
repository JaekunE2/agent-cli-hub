use super::*;
pub(super) fn draw(g:&graph::Graph,title:&str)->String{
    let n=g.groups.len();
    let (w,h)=(188+82*n,72+52*n);
    let (axes,files)=if g.en{("From ↓ / To →","Files")}else{("출발 ↓ / 대상 →","파일")};
    let mut svg=format!(r#"<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="group" aria-labelledby="diagram-title"><title id="diagram-title">{title} · {}</title><style>{}</style><rect width="{w}" height="{h}" fill="var(--paper)"/><text class="muted" x="16" y="25">{axes}</text>"#,label(g.en),include_str!("matrix.css"));
    for (r,from) in g.groups.iter().enumerate(){
        let y=60+r*52;
        svg+=&format!(r##"<text text-anchor="middle" x="{}" y="48">{}</text><a href="#files-{}"><text x="16" y="{}">{}</text><text class="muted" x="16" y="{}">{files} {}</text></a>"##,217+r*82,from.title,from.id,y+22,from.title,y+41,from.files.len());
        for (c,to) in g.groups.iter().enumerate(){
            let x=176+c*82;
            let count=g.edges.get(&(r,c)).map_or(0,Vec::len);
            let class=if count>0{"cell linked"}else{"cell"};
            let text=if count>0{count.to_string()}else{"·".into()};
            let cell=format!(r#"<rect class="{class}" x="{}" y="{}" width="76" height="46" rx="5"/><text text-anchor="middle" x="{}" y="{}">{text}</text>"#,x+3,y+3,x+41,y+32);
            if count==0{svg+=&cell;continue}
            let name=format!("{} → {} · {count}",from.title,to.title);
            svg+=&format!(r##"<a href="#links-{}-{}" aria-label="{name}"><title>{name}</title>{cell}</a>"##,from.id,to.id);
        }
    }
    svg+"</svg>"
}
