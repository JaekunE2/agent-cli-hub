#include <bcrypt.h>
#pragma comment(lib,"bcrypt.lib")

static bool matches(HANDLE file,const wchar_t* expected,bool* readable=nullptr){
    BCRYPT_HASH_HANDLE hash=nullptr;
    if(BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE,&hash,nullptr,0,nullptr,0,0))return false;
    BYTE buf[65536],digest[32]{};
    DWORD n;
    bool same=false;
    while(ReadFile(file,buf,sizeof(buf),&n,nullptr)){
        if(!n){
            same=BCryptFinishHash(hash,digest,sizeof(digest),0)==0;
            break;
        }
        if(BCryptHashData(hash,buf,n,0))break;
    }
    BCryptDestroyHash(hash);
    if(readable)*readable=same;
    const wchar_t* hex=L"0123456789abcdef";
    for(auto b:digest){
        if(!same||*expected++!=hex[b>>4]||*expected++!=hex[b&15])return false;
    }
    return same;
}

// Only take an exclusive write handle if the installer would replace this file.
// Never create, truncate or modify a target while probing it.
static int fileState(const wchar_t* path,const wchar_t* digest){
    if(digest){
        HANDLE f=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,
            FILE_FLAG_SEQUENTIAL_SCAN|FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
        if(f==INVALID_HANDLE_VALUE)return -1;
        bool readable=false;
        bool same=matches(f,digest,&readable);
        CloseHandle(f);
        if(!readable)return -1;
        if(same)return 1;
    }
    HANDLE f=CreateFileW(path,GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_EXISTING,
        FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
    if(f==INVALID_HANDLE_VALUE)return -1;
    BY_HANDLE_FILE_INFORMATION info{};
    bool writable=GetFileInformationByHandle(f,&info)&&info.nNumberOfLinks==1&&
        !(info.dwFileAttributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY|
            FILE_ATTRIBUTE_READONLY|FILE_ATTRIBUTE_HIDDEN|FILE_ATTRIBUTE_SYSTEM));
    CloseHandle(f);
    return writable?0:-1;
}

// Walk from the volume root. A missing path needs creation rights on the first
// existing parent, not a probe file or a partially created folder tree.
static bool canInstall(wchar_t* path,const wchar_t* key,bool updating){
    wchar_t* first=path+3;
    if(path[0]==L'\\'&&path[1]==L'\\'){
        if(path[2]==L'?'||path[2]==L'.')return false;
        auto server=wcschr(path+2,L'\\');
        auto share=server?wcschr(server+1,L'\\'):nullptr;
        if(!share)return false;
        first=share+1;
    }else if(path[1]!=L':'||path[2]!=L'\\')return false;
    if(wcspbrk(first,L"/:")||wcsstr(first,L".\\")||wcsstr(first,L" \\")||wcsstr(first,L"\\\\"))return false;
    const bool folder=!lstrcmpW(key,L"dir");
    for(auto part=first;;){
        auto sep=wcschr(part,L'\\');
        if(sep)*sep=0;
        DWORD attr=GetFileAttributesW(path);
        if(attr==INVALID_FILE_ATTRIBUTES){
            DWORD error=GetLastError();
            if(error!=ERROR_FILE_NOT_FOUND&&error!=ERROR_PATH_NOT_FOUND)return false;
            if(part==first)*part=0;
            else part[-1]=0;
            DWORD access=sep||folder?FILE_ADD_SUBDIRECTORY:FILE_ADD_FILE;
            HANDLE dir=CreateFileW(path,access|FILE_READ_ATTRIBUTES,
                FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
            if(dir==INVALID_HANDLE_VALUE)return false;
            BY_HANDLE_FILE_INFORMATION info{};
            bool allowed=GetFileInformationByHandle(dir,&info)&&
                (info.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT))==FILE_ATTRIBUTE_DIRECTORY;
            CloseHandle(dir);
            return allowed;
        }
        if(attr&FILE_ATTRIBUTE_REPARSE_POINT)return false;
        if(!sep){
            if(folder)return (attr&FILE_ATTRIBUTE_DIRECTORY)!=0;
            if(attr&FILE_ATTRIBUTE_DIRECTORY)return false;
            if(!lstrcmpW(key,L"keep"))return true;
            return fileState(path,updating&&lstrlenW(key)==64?key:nullptr)>=0;
        }
        if(!(attr&FILE_ATTRIBUTE_DIRECTORY))return false;
        *sep=L'\\';
        part=sep+1;
    }
}

// The stack holds the relative name, digest or mode, and the two plugin arguments.
// Return an empty name for success or preserve the failed target for the message.
PLUGIN(Preflight){
    (void)host;
    wchar_t path[1024],key[68];
    take(stack,path,1024);
    int updating=number(stack);
    take(stack,key,68);
    if(!*stack)return;
    auto name=(*stack)->text;
    int len=lstrlenW(path);
    if(len<3||len+lstrlenW(name)+1>=MAX_PATH)return;
    if(path[len-1]!=L'\\')lstrcatW(path,L"\\");
    lstrcatW(path,name);
    if(canInstall(path,key,updating==1))*name=0;
}

// Return 1 for identical, 0 for missing/changed, -1 for a link or unreadable file.
PLUGIN(Same){
    (void)host;
    wchar_t dir[1024];
    take(stack,dir,1024);
    auto key=(*stack)->text;
    int result=-1;
    if(lstrlenW(key)>65 && lstrlenW(dir)+lstrlenW(key+65)<1022){
        lstrcatW(dir,L"\\");
        lstrcatW(dir,key+65);
        DWORD attr=GetFileAttributesW(dir);
        if(attr==INVALID_FILE_ATTRIBUTES){
            if(GetLastError()==ERROR_FILE_NOT_FOUND)result=0;
        }else if(!(attr&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY))){
            result=fileState(dir,key);
        }
    }
    lstrcpyW(key,result<0?L"-1":result?L"1":L"0");
}
