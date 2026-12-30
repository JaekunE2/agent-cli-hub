use napi_derive::napi;

#[napi]
pub fn model_args(agent: String, model: String, effort: String) -> Vec<String> {
    let mut out = vec![];
    if agent == "cursor" {
        return out;
    }
    let (m, e) = if agent == "agy" {
        crate::agy::resolve(&model, &effort)
    } else {
        (model, effort)
    };
    let codex = agent == "codex";
    if !m.is_empty() {
        out.extend([if codex { "-m" } else { "--model" }.into(), m]);
    }
    if !e.is_empty() {
        if codex {
            out.extend(["-c".into(), format!("model_reasoning_effort=\"{e}\"")]);
        } else {
            out.extend(["--effort".into(), e]);
        }
    }
    out
}

#[napi]
pub fn launch_args(
    agent: String,
    resume: String,
    fork: bool,
    skip: bool,
    model: String,
    effort: String,
) -> Vec<String> {
    let mut out = vec![];
    if agent == "cursor" {
        return out;
    }
    let codex = agent == "codex";
    if !codex && !resume.is_empty() {
        out.extend([
            if agent == "agy" {
                "--conversation"
            } else {
                "--resume"
            }
            .into(),
            resume.clone(),
        ]);
    }
    if agent == "claude" && fork {
        out.push("--fork-session".into());
    }
    if skip {
        out.push(
            if codex {
                "--dangerously-bypass-approvals-and-sandbox"
            } else {
                "--dangerously-skip-permissions"
            }
            .into(),
        );
    }
    out.extend(model_args(agent, model, effort));
    if codex && !resume.is_empty() {
        out.extend(["resume".into(), resume]);
    }
    out
}

#[napi]
pub fn bracket_paste(agent: String, length: u32, multiline: bool, slash: bool) -> bool {
    !slash && (agent == "codex" || multiline || (agent != "cursor" && length > 80))
}
