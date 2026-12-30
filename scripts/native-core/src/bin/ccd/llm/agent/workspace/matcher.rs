// Match the same path components as the structured chat workspace.
type Result<T>=std::result::Result<T,&'static str>;
const INVALID:&str="와일드카드 검색 경로를 확인하세요.";
#[path="../../../../hub-server/structured/tools/workspace/glob.rs"]
mod glob;
pub(super) use glob::matcher;
