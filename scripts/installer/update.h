#include <bcrypt.h>
#pragma comment(lib,"bcrypt.lib")

static bool matches(HANDLE file,const wchar_t* expected){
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
    const wchar_t* hex=L"0123456789abcdef";
    for(auto b:digest){
        if(!same||*expected++!=hex[b>>4]||*expected++!=hex[b&15])return false;
    }
    return same;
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
            HANDLE f=CreateFileW(dir,GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,
                FILE_FLAG_SEQUENTIAL_SCAN|FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
            if(f!=INVALID_HANDLE_VALUE){
                result=matches(f,key)?1:0;
                CloseHandle(f);
            }
        }
    }
    lstrcpyW(key,result<0?L"-1":result?L"1":L"0");
}
