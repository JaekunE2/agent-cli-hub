use super::*;

#[test]
fn startup_menu_excludes_permission_login_and_stale_prompts(){
    let options="Update available\n› 1. Update now\n  2. Not now\nEnter to select";
    let rows=|t:&str|t.lines().map(str::to_string).collect::<Vec<_>>();
    let lines=rows(options);
    assert_eq!(assess(&lines),("selection",false,"confirmation"));
    assert_eq!(keys(&lines).as_deref(),Some("\x1b[B\r"));
    let keep="› Keep current model\nSwitch to new model\nEnter select · esc back";
    assert_eq!(keys(&rows(keep)).as_deref(),Some("\r"));
    assert!(keys(&rows(&options.replace("2.","3."))).is_none());
    assert!(keys(&rows(&options.replace("Not now","Yes, proceed"))).is_none());
    assert!(keys(&rows(&format!("Sign in with ChatGPT\n{options}"))).is_none());
    assert!(keys(&rows(&format!("Do you want to run this command?\n{options}"))).is_none());
    assert!(keys(&rows(&format!("{options}\n›"))).is_none());
    assert_eq!(assess(&rows("Sign in with ChatGPT\nPress Enter to continue")).2,"login");
    assert_eq!(assess(&rows("This conversation is open in another app\nClose it there and press R to continue here")).2,"conversation-lock");
    assert_eq!(assess(&rows("Sign in with ChatGPT\n›")).0,"");
    let codex_goal="Replace goal?\n› 1. Replace goal\n  2. Keep current goal\nenter select · esc back\n›\n? for shortcuts · gpt-5.4 · 80% left";
    assert_eq!(assess(&rows(codex_goal)),("selection",false,""));
    assert!(keys(&rows(codex_goal)).is_none());
}
