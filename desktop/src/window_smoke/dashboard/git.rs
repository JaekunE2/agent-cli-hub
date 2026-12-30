use super::*;
pub(super) fn check(window:&tauri::WebviewWindow)->Result<(),String>{
    window.eval(r#"(async()=>{
        const {projects}=await api('/api/projects');
        const project=projects.find(p=>p.name==='Hub fixture');
        const drawer=openDrawer({title:'Git',width:760,bodyHTML:'<div data-git-panel></div>'});
        await mountGitReviewPanel(drawer.querySelector('[data-git-panel]'),{projectId:project.id,compact:true});
    })()"#).map_err(|e|e.to_string())?;
    let item=r#"document.querySelector('[data-gr-file="folder/첫 작업 [1].txt"][data-gr-staged="1"]')"#;
    driver::wait(window,item,"desktop Git file")?;
    window.eval(&format!("{item}.click()")).map_err(|e|e.to_string())?;
    driver::wait(window,"document.querySelector('[data-gr-diff-pre]')?.textContent.includes('+two')","desktop staged diff")?;
    window.eval("document.querySelector('[data-gr-tab=graph]').click()").map_err(|e|e.to_string())?;
    driver::wait(window,r#"document.querySelector('[data-commit="0"][aria-current="true"]')?.textContent.includes('다음')"#,"desktop current commit")
}
