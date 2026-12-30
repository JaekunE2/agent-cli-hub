// Parse a quoted patch or heredoc strictly as text. No command execution.
pub(super) fn recover(raw: &str) -> Option<String> {
    if raw.encode_utf16().count() > 64000 { return None }
    let input = raw.trim().replace("\r\n","\n");
    let mut body = input.as_str();
    if let Some(fenced) = body.strip_prefix("```") {
        let (language, code) = fenced.split_once('\n')?;
        if !matches!(language.trim().to_ascii_lowercase().as_str(),""|"sh"|"bash"|"diff"|"patch") { return None }
        body = code.strip_suffix("\n```")?;
    }
    if body.starts_with("apply_patch") {
        let (spec, payload) = body.split_once('\n')?;
        let wrapper = regex::Regex::new(
            r#"^apply_patch[ \t]+<<[ \t]*(?:'([a-zA-Z_]\w*)'|"([a-zA-Z_]\w*)"|([a-zA-Z_]\w*))[ \t]*$"#
        ).ok()?;
        let caps = wrapper.captures(spec)?;
        let end = (1..=3).find_map(|i| caps.get(i))?;
        body = payload.strip_suffix(end.as_str())?.strip_suffix('\n')?;
    }
    (body.starts_with("*** Begin Patch\n") && body.ends_with("\n*** End Patch")).then(||body.to_owned())
}
