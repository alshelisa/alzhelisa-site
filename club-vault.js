// The normal admin sign-in derives this non-extractable AES-GCM key.
// IndexedDB retains the CryptoKey for the same authenticated browser session.
// Neither the admin password nor raw key bytes are persisted.
const utf8=s=>new TextEncoder().encode(s);
const decode=b=>new TextDecoder().decode(b);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const vaultMarker='Alzhelisa club vault v1';
export async function deriveClubKey(secret,uid){
 if(!secret||!uid||!crypto?.subtle)throw Error('Не удалось открыть защищённое хранилище.');
 const material=await crypto.subtle.importKey('raw',utf8(secret),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:utf8('alzhelisa-club-vault:v1:'+uid),iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealClubSecret(key,value,context){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8(context)},key,utf8(value));
 return{iv:b64(iv),cipher:b64(cipher)};
}
export async function openClubSecret(key,record,context){
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(record.iv),additionalData:utf8(context)},key,un64(record.cipher));
 return decode(data);
}
export function randomClubPassword(){
 let result='';const buf=new Uint8Array(16);
 // Reject 250–255 so each digit is equally likely; leading zeros are retained.
 while(result.length<7){crypto.getRandomValues(buf);for(const b of buf){if(b<250)result+=String(b%10);if(result.length===7)break}}
 return result;
}
export const validClubPassword=s=>/^\d{7}$/.test(String(s));

// Cache only a browser-managed non-extractable CryptoKey, never password/key bytes.
// Bind it to the authenticated UID and Firebase auth_time, discard it on logout.
let sessionQueue=Promise.resolve();
function sessionOperation(mode,operation){
 const work=sessionQueue.catch(()=>{}).then(()=>new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error('IndexedDB unavailable'));return}
  const request=indexedDB.open('alzhelisa-club-admin-session-v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('keys');
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('IndexedDB blocked'));
  request.onsuccess=()=>{
   const db=request.result;
   try{
    const tx=db.transaction('keys',mode),result=operation(tx.objectStore('keys'));
    tx.oncomplete=()=>{db.close();resolve(result.result)};
    tx.onabort=tx.onerror=()=>{db.close();reject(tx.error)};
   }catch(e){db.close();reject(e)}
  };
 }));
 sessionQueue=work.catch(()=>{});return work;
}
const sessionId=async user=>{
 const {authTime}=await user.getIdTokenResult();
 if(!user.uid||!authTime)throw Error('Missing authentication session');
 return user.uid+':'+authTime;
};
export async function rememberClubSession(user,key,isCurrent=()=>true){
 try{if(key.extractable||key.algorithm.name!=='AES-GCM')return;const id=await sessionId(user);if(!isCurrent())return;await sessionOperation('readwrite',store=>isCurrent()?store.put({id,key},'current'):store.get('current'))}catch{/* Auth still works in memory when browser storage is unavailable. */}
}
export async function restoreClubSession(user){
 try{const id=await sessionId(user),record=await sessionOperation('readonly',store=>store.get('current'));return record?.id===id&&record.key?.extractable===false&&record.key?.algorithm?.name==='AES-GCM'?record.key:null}catch{return null}
}
export async function forgetClubSession(){
 try{await sessionOperation('readwrite',store=>store.delete('current'))}catch{/* No readable cache to clear. */}
}
