#include "retire-research.h"
#include "retire-hub.h"
// Only remove a known, unmodified single-link asset. Keep the same handle
// from hashing through deletion so a replacement cannot be deleted by path.
static bool retireAsset(const wchar_t* root,const wchar_t* key,bool hostFile=false){
    if(!*root||lstrlenW(root)>900||lstrlenW(key)<69||key[64]!=L'|')return false;
    auto name=key+65;
    const wchar_t* folder=L"\\hub";
    const wchar_t* sub=hostFile?nullptr:L"\\public";
    const wchar_t* plugin=nullptr;
    wchar_t packageName[64]={L'\\'};
    if(hostFile){
        if(legacyHubFile(name)){
            name+=4;
            if(!wcsncmp(name,L"adapters/",9)){sub=L"\\adapters";name+=9;}
            else if(!wcsncmp(name,L"office/",7)){sub=L"\\office";name+=7;}
            else if(!wcsncmp(name,L"convert-kit/",12)){sub=L"\\convert-kit";name+=12;}
            else if(!wcsncmp(name,L"plugins/",8)){
                sub=L"\\plugins";
                name+=8;
                const auto end=wcschr(name,L'/');
                if(!end||end==name||end-name>=_countof(packageName)-1)return false;
                for(auto p=name;p<end;p++){
                    if(!((*p>=L'a'&&*p<=L'z')||*p==L'-'))return false;
                    packageName[1+p-name]=*p;
                }
                plugin=packageName;
                name=end+1;
            }
        }
        else if(!lstrcmpW(name,L"ai-usage/server.js")||!lstrcmpW(name,L"ai-usage/i18n.js")||
                !lstrcmpW(name,L"ai-usage/claude-limits.js")){
            folder=L"\\ai-usage";
            name+=9;
        }else if((sub=researchFolder(name))!=nullptr){
            folder=L"\\research-harness";
            name=wcsrchr(name,L'/')+1;
        }else return false;
    }
    if(wcspbrk(name,L"\\/:")||lstrlenW(name)<3||lstrlenW(name)>100||
       lstrcmpW(name+lstrlenW(name)-3,L".js"))return false;
    wchar_t path[1024];
    const wchar_t* parts[]={root,folder,sub,plugin};
    size_t len=lstrlenW(name)+1;
    for(auto p:parts)if(p)len+=lstrlenW(p);
    if(len>=_countof(path))return false;
    lstrcpyW(path,root);
    HANDLE dirs[4]{};
    bool removed=false;
    for(int i=0;i<_countof(parts)&&parts[i];i++){
        if(i)lstrcatW(path,parts[i]);
        dirs[i]=CreateFileW(path,FILE_READ_ATTRIBUTES,FILE_SHARE_READ|FILE_SHARE_WRITE,
            nullptr,OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
        BY_HANDLE_FILE_INFORMATION info{};
        if(!GetFileInformationByHandle(dirs[i],&info)||
           (info.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT))!=FILE_ATTRIBUTE_DIRECTORY)
            goto done;
    }
    if(hostFile&&!lstrcmpW(folder,L"\\research-harness")&&!unusedHarness(root))goto done;
    lstrcatW(path,L"\\");
    lstrcatW(path,name);
    {
        HANDLE f=CreateFileW(path,GENERIC_READ|DELETE,0,nullptr,OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
        if(f!=INVALID_HANDLE_VALUE){
            BY_HANDLE_FILE_INFORMATION info{};
            FILE_DISPOSITION_INFO del{TRUE};
            if(GetFileInformationByHandle(f,&info)&&info.nNumberOfLinks==1&&
               !(info.dwFileAttributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY))&&
               matches(f,key))
                removed=SetFileInformationByHandle(f,FileDispositionInfo,&del,sizeof(del))!=0;
            CloseHandle(f);
        }
    }
done:
    for(auto d:dirs)if(d&&d!=INVALID_HANDLE_VALUE)CloseHandle(d);
    return removed;
}

PLUGIN(Retire){
    (void)host;
    wchar_t dir[1024],key[256];
    take(stack,dir,1024);
    take(stack,key,256);
    retireAsset(dir,key);
}
PLUGIN(RetireHost){
    (void)host;
    wchar_t dir[1024],key[256];
    take(stack,dir,1024);
    take(stack,key,256);
    retireAsset(dir,key,true);
}
