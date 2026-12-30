// JS reads only the first three numeric prefixes. ~1 differs from ~1.0.
fn parts(s: &str) -> ([f64; 3], bool) {
    let mut values = [0.; 3];
    let mut minor = false;
    for (i, p) in s.strip_prefix('v').unwrap_or(s).split(['.', '+', '-']).take(3).enumerate() {
        let p = p.trim_start();
        let end = p.bytes().take_while(u8::is_ascii_digit).count();
        values[i] = p[..end].parse().unwrap_or(0.);
        minor |= i == 1;
    }
    (values, minor)
}

pub(crate) fn satisfies(version: &str, range: &str) -> bool {
    let (v, minor) = parts(version);
    range.split(|c: char| c.is_whitespace() || c == '\u{feff}').filter(|s| !s.is_empty()).all(|part| {
        let op = [">=", "<=", ">", "<", "=", "^", "~"].into_iter()
            .find(|op| part.starts_with(*op)).unwrap_or("");
        let raw = &part[op.len()..];
        let n = raw.strip_prefix('v').unwrap_or(raw);
        if n.is_empty() || !n.bytes().all(|b| b.is_ascii_digit() || b == b'.') { return false; }
        let (r, has_minor) = parts(n);
        match op {
            ">" => v > r, "<" => v < r, "=" => v == r, "<=" => v <= r,
            "^" => v >= r && v[0] == r[0],
            "~" => v >= r && v[..2] == r[..2] && minor == has_minor,
            _ => v >= r,
        }
    })
}
