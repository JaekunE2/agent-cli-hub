// Only asynchronous public entry points can be registered before the view is opened.
pub(super) fn views(path:&str)->Option<&'static str>{
    Some(match path{
        "/git-review-ui.js"=>"showEditOverlaps mountGitReviewPanel openSessionGit",
        "/project-floorplan.js"=>"projectFloorplan renderFloorplanInto renderStandaloneFloorplan",
        "/vault.js"=>"viewVault",
        "/app-store-ui.js"=>"viewAppStore",
        "/relay-ui.js"=>"openCHBookRelayDrawer",
        "/automation-ui.js"=>"openAutomationDrawer",
        "/backup-ui.js"=>"openSettingsBackupDrawer",
        "/compare-ui.js"=>"openCompareDrawer",
        _=>return None
    })
}
