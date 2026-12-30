use super::*;
pub(super) struct Group<'a>{
    pub id:&'static str,pub title:&'static str,pub files:Vec<&'a V>,
}
pub(super) struct Graph<'a>{
    pub en:bool,pub groups:Vec<Group<'a>>,pub edges:HashMap<(usize,usize),Vec<&'a V>>,pub count:usize,
}
impl<'a> Graph<'a>{
    pub fn new(fp:&'a V,en:bool)->Self{
        let nodes=rows(&fp["nodes"]);
        let mut index=HashMap::new();
        let mut groups=vec![];
        for (id,ko,english) in [("ui","화면 UI","UI"),("api","서버 API","API"),("service","코어","Core"),
            ("data","데이터","Data"),("test","테스트","Tests"),("config","설정·문서","Config")]{
            let files=nodes.iter().filter(|n|n["layer"]==id||id=="config"&&n["layer"]=="docs").collect::<Vec<_>>();
            if files.is_empty(){continue}
            for v in &files{index.insert(s(&v["id"]),groups.len());}
            groups.push(Group{id,title:if en{english}else{ko},files});
        }
        let mut edges=HashMap::<_,Vec<_>>::new();
        for e in rows(&fp["edges"]){
            if let (Some(&a),Some(&b))=(index.get(s(&e["from"])),index.get(s(&e["to"]))){
                edges.entry((a,b)).or_default().push(e)
            }
        }
        Self{en,groups,edges,count:nodes.len()}
    }
}
pub(super) fn id(path:&str)->String{
    format!("node-{}",&crate::schedule::storage::digest(path.as_bytes())[..16])
}
pub(super) fn details(f:&V)->V{
    let mut items=vec![];
    for key in ["endpoints","calls"]{
        for v in rows(&f[key]).iter().take(3){
            let line=format!("{} {}",s(&v["method"]),s(&v["path"]));
            items.push(json!({"text":line.trim(),"line":v["line"]}));
        }
    }
    let file=s(&f["id"]);
    json!({"path":file,"id":id(file),"line":items.first().and_then(|i|i["line"].as_u64()).unwrap_or(1),"details":items})
}
