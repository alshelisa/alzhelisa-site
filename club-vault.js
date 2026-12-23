// Club credentials are encrypted with a random key held in an immutable,
// administrator-only Firestore document. Access depends on Firebase admin auth,
// not on extra password prompts or browser storage. Legacy v1 secrets can migrate.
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

export function newAdminClubKey(){return b64(crypto.getRandomValues(new Uint8Array(32)))}
export async function importAdminClubKey(value){
 const bytes=un64(value);if(bytes.length!==32)throw Error('Invalid club key');
 return crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
