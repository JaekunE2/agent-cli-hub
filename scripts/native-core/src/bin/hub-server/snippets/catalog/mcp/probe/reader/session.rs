use super::*;

pub(super) struct Conn{
    pub session:wire::Session,
    _permit:tokio::sync::SemaphorePermit<'static>,
}

impl Conn{
    pub(super) async fn open(reader:&Reader,name:&str)->Option<Self>{
        let permit=ACTIVE.try_acquire().ok()?;
        let cfg=reader.checked(name).await?;
        let url=wire::local(s(&cfg,"url"),reader.port).ok()?;
        let session=wire::open(url,&cfg).await?;
        Some(Self{session,_permit:permit})
    }

    pub(super) async fn tools(&mut self)->Option<V>{
        let mut entries=vec![];
        let mut next=json!({});
        let mut cursors=std::collections::HashSet::new();
        let mut names=std::collections::HashSet::new();
        let mut size=0;
        for id in 2..10{
            let page=self.session.request("tools/list",next,id).await?;
            for tool in page["tools"].as_array()?{
                let name=s(tool,"name");
                if name.len()>96||name.is_empty()||!names.insert(name.to_owned())||
                    !name.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_.".contains(&b)){return None}
                let hints=&tool["annotations"];
                if hints["readOnlyHint"]!=true||hints["destructiveHint"]==true||hints["openWorldHint"]!=false||
                    tool["inputSchema"]["type"]!="object"{continue}
                let def=json!({"name":name,"description":s(tool,"description").chars().take(400).collect::<String>(),
                    "inputSchema":tool["inputSchema"]});
                size+=def.to_string().len();
                if entries.len()>=48||size>32000{return None}
                entries.push(def);
            }
            let Some(cursor)=page.get("nextCursor").filter(|v|!v.is_null()) else{return Some(V::Array(entries))};
            let cursor=cursor.as_str()?;
            if cursor.is_empty()||cursor.len()>512||!cursors.insert(cursor.to_owned()){return None}
            next=json!({"cursor":cursor});
        }
        None
    }
}
