use super::*;
fn regex(s:&str)->Regex{Regex::new(s).unwrap()}
static ROUTE:LazyLock<Regex>=LazyLock::new(||regex(r#"(?i)\b(?:app|router|server|fastify|bp)\.(get|post|put|patch|delete|all|route)\s*\(\s*['"\x60](/[^'"\x60\s?]{0,300})"#));
static PATH:LazyLock<Regex>=LazyLock::new(||regex(r#"\b(?:p|path|pathname|url\.pathname)\s*===\s*['"\x60](/[^'"\x60\s?]{0,300})"#));
static VERB:LazyLock<Regex>=LazyLock::new(||regex(r#"(?i)req\.method\s*===\s*['"](GET|POST|DELETE|PUT|PATCH)"#));
static CALL:LazyLock<Regex>=LazyLock::new(||regex(r#"(?i)\b(?:fetch|api|axios(?:\.(?:get|post|put|patch|delete))?)\s*\(\s*['"\x60](/(?:api|auth|graphql)[^'"\x60\s?$]{0,300})"#));
static AUTH:LazyLock<Regex>=LazyLock::new(||regex(r"(?i)\b(?:authed|requireAuth|verifyToken|jwt|session|authenticate|isAuthenticated|x-token)\b"));
pub(super) fn find(body:&str,name:&str,token:&str)->(Vec<V>,Vec<V>){
    let mut seen=HashSet::new();
    let (mut ends,mut calls)=(vec![],vec![]);
    let auth=AUTH.is_match(body);
    for (i,line) in body.lines().enumerate(){
        let mut add=|method:&str,path:&str|{
            if ends.len()<120&&seen.insert((method.to_owned(),path.to_owned())){
                ends.push(json!({"method":method,"path":clean(path,token),"line":i+1,"file":name,"hasAuth":auth}))
            }
        };
        for m in ROUTE.captures_iter(line).take(120){
            let verb=m[1].to_uppercase();
            add(if verb=="ROUTE"{"ANY"}else{&verb},&m[2])
        }
        for m in PATH.captures_iter(line).take(120){
            let v=VERB.captures(line).map_or("ANY".into(),|v|v[1].to_uppercase());
            add(&v,&m[1])
        }
        for m in CALL.captures_iter(line).take(120){
            if calls.len()<120&&seen.insert((String::new(),m[1].to_owned())){
                calls.push(json!({"path":clean(&m[1],token),"line":i+1,"file":name}))
            }
        }
    }
    (ends,calls)
}
