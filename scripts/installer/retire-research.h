// Existing projects can call the old entry points directly. Only retire
// files under the known stock 1.0.9 configuration with no research root.
static bool unusedHarness(const wchar_t* root){
    wchar_t path[1024];
    if(lstrlenW(root)>900)return false;
    SetLastError(ERROR_SUCCESS);
    if(GetEnvironmentVariableW(L"RH_PROJECTS_ROOT",nullptr,0)||GetLastError()!=ERROR_ENVVAR_NOT_FOUND)return false;
    lstrcpyW(path,root);
    lstrcatW(path,L"\\research");
    if(GetFileAttributesW(path)!=INVALID_FILE_ATTRIBUTES||GetLastError()!=ERROR_FILE_NOT_FOUND)return false;
    lstrcpyW(path,root);
    lstrcatW(path,L"\\research-harness\\config.json");
    HANDLE f=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
    if(f==INVALID_HANDLE_VALUE)return false;
    BY_HANDLE_FILE_INFORMATION info{};
    bool safe=GetFileInformationByHandle(f,&info)&&info.nNumberOfLinks==1&&
        !(info.dwFileAttributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY))&&info.nFileSizeHigh==0&&
        info.nFileSizeLow<65536&&matches(f,L"1633f5f99ca337d8739c7ab58d722903c1f4ed57365ab26052006b869037bfbf");
    CloseHandle(f);
    return safe;
}
static const wchar_t* researchFolder(const wchar_t* name){
    if(!lstrcmpW(name,L"research-harness/hooks/common.js")||
       !lstrcmpW(name,L"research-harness/hooks/session-start.js")||
       !lstrcmpW(name,L"research-harness/hooks/stop.js")||
       !lstrcmpW(name,L"research-harness/hooks/stop-failure.js"))return L"\\hooks";
    if(!lstrcmpW(name,L"research-harness/tools/verify-bib.js")||
       !lstrcmpW(name,L"research-harness/tools/gpt-review.js")||
       !lstrcmpW(name,L"research-harness/tools/venue-benchmark.js"))return L"\\tools";
    if(!lstrcmpW(name,L"research-harness/lib/reviewgate.js")||
       !lstrcmpW(name,L"research-harness/lib/project.js"))return L"\\lib";
    return nullptr;
}
