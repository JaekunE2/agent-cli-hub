use super::*;
// Omit all files in a new invalid plugin together. Never evict a working version mid-update.
pub(super) fn load(old:Option<&Page>)->Option<(String,HashMap<String,Asset>)>{
    let tags=mobile::tags()+&crate::plugins::tags();
    let mut assets=HashMap::new();
    let mut skip=std::collections::HashSet::new();
    let scripts=Regex::new(r#"<script src="(/plugins/([^/"]+)/[^/"]+)"></script>"#).ok()?;
    for m in scripts.captures_iter(&tags){
        let id=&m[2];
        let url=&m[1];
        let previous=old.and_then(|p|p.assets.get(url));
        if let Some(file)=files::validated(url,previous){
            assets.insert(url.to_owned(),file);
        }else if previous.is_some(){
            return None
        }else{
            skip.insert(id.to_owned());
        }
    }
    if skip.is_empty(){return Some((tags,assets))}
    let tags=scripts.replace_all(&tags,|m:&regex::Captures|{
        if skip.contains(&m[2]){assets.remove(&m[1]);String::new()}else{m[0].to_owned()}
    }).into_owned();
    Some((tags,assets))
}
