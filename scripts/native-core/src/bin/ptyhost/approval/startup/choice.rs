use regex::Regex;
use std::sync::LazyLock;

static OPTION:LazyLock<Regex>=LazyLock::new(||Regex::new(r"^([›❯>▶]\s*)?(?:([1-6])[.)]\s*)?(.+)$").unwrap());
const MENUS:[(&[&str],&[&str]);3]=[
    (&["update now"],&["skip","skip for now","skip until next version","not now","later"]),
    (&["restart with these settings"],&["run without daemon this time"]),
    (&["switch to new model","switch to the new model"],&["keep current model"])
];
// Navigate only one complete, benign startup menu. Never choose Yes, trust or a new permission.
pub(crate) fn keys(lines:&[String])->Option<String>{
    let rows:Vec<_>=lines.iter().rev().map(|s|s.trim_matches([' ','│','┃','║','╎']).trim())
        .filter(|s|!s.is_empty()).take(20).map(str::to_ascii_lowercase).collect();
    if !rows.first()?.starts_with("enter to select")&&!rows[0].starts_with("enter select")&&
        !rows[0].starts_with("press enter to select")&&!rows[0].starts_with("enter to confirm"){return None}
    if rows.iter().any(|r|r.contains('?')||["trust","login","log in","sign in","authenticate","allow","permission",
        "approval","execute","would you","do you","to continue","press r","bypass"].iter().any(|t|r.contains(t))){return None}
    let (other,names)=MENUS.iter().find(|(from,_)|rows.iter().any(|r|from.iter().any(|f|r.ends_with(f))))?;
    if other[0]=="update now"&&!rows.iter().any(|r|r.contains("update available")){return None}
    let (mut selected,mut target,mut n,mut numbered)=(None,None,0i32,None);
    for line in rows.iter().skip(1).rev(){
        let c=OPTION.captures(line)?;
        let item=&c[3];
        let yes=names.contains(&item);
        if !yes&&!other.contains(&item){
            if c.get(1).is_some()||c.get(2).is_some()||n>0{return None}
            continue
        }
        n+=1;
        if yes&&target.replace(n).is_some(){return None}
        if c.get(1).is_some()&&selected.replace(n).is_some(){return None}
        let index=c.get(2);
        if numbered.replace(index.is_some()).is_some_and(|b|b!=index.is_some())||
            index.is_some_and(|x|x.as_str().parse::<i32>().ok()!=Some(n)){return None}
    }
    if n!=2{return None}
    Some(match target?-selected?{-1=>"\x1b[A\r",0=>"\r",1=>"\x1b[B\r",_=>return None}.to_owned())
}
