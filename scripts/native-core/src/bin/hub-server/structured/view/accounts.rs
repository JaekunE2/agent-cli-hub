use super::*;

pub(super) fn choices(agent:&str)->Result<V>{
    let mut list=cli::accounts(agent)?;
    crate::projects::options::decorate(agent,&mut list);
    if agent=="agy"{
        let profiles=crate::dashboard::google_logins(true);
        for profile in profiles{
            let active=profile["active"]==true;
            let id=if active{json!("local")}else{profile["id"].clone()};
            let row=json!({"id":id,"label":profile["label"],"plan":profile["plan"],"active":active,
                "googleLogin":true,"selectable":active,"standby":!active});
            if active{list[0]=row}else{list.push(row)}
        }
    }
    Ok(V::Array(list))
}
