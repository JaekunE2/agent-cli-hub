use super::*;
#[test]
fn floorplan_matches_relative_imports_and_routes_without_exposing_content(){
    let input=[("src/pkg/main.py","from . import (\n    helper as local, # a sibling\n)\nfrom ..shared import task\nimport pkg.util as util, nonexistent"),
        ("src/pkg/helper.py","pass"),("src/pkg/util.py","pass"),("src/shared.py","def task(): pass"),
        ("public/app.js","fetch('/api/items')"),("server/routes.js","const db = require('./store');\napp.get('/api/items', () => db.all())"),
        ("server/store.js","const value = 'only-in-source';")];
    let ids=input.iter().map(|i|i.0).collect::<HashSet<_>>();
    let mut services=BTreeSet::new();
    let nodes=input.iter().map(|(id,raw)|{
        let mut node=parse::file(id,raw,0,&mut services,"");
        node["imports"]=json!(imports::find(id,raw,&ids));
        node
    }).collect();
    let fp=summary::finish(nodes,vec![],services,true);
    assert_eq!(fp["stats"]["files"],7);
    assert_eq!(fp["stats"]["edges"],5);
    assert_eq!(fp["stats"]["matchedCalls"],1);
    assert!(!fp.to_string().contains("only-in-source"));
}
