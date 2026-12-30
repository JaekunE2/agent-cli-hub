use napi_derive::napi;

// Path separators, case and Unicode are normalized at the JS boundary.
fn covers(parent: &str, child: &str) -> bool {
    child == parent || child.strip_prefix(parent).is_some_and(|tail| tail.starts_with('/'))
}

#[napi]
pub fn path_covers(parent: String, child: String) -> bool {
    covers(&parent, &child)
}

#[napi]
pub fn first_overlap(a: Vec<String>, b: Vec<String>) -> Option<u32> {
    a.iter().position(|x| b.iter().any(|y| covers(x, y) || covers(y, x)))
        .map(|i| i as u32)
}
