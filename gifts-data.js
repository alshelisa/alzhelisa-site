import { db } from './fb.js';
import { collection, doc, query, where, onSnapshot, addDoc, setDoc, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const config=doc(db,'giftCatalog','public');
const products=collection(db,'giftProducts');
export const defaultConfig=()=>({enabled:false,featured:''});
function observe(ref,next,fail){
 return onSnapshot(ref,{includeMetadataChanges:true},snap=>{
  if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)next(snap);
 },fail);
}
export const watchConfig=(next,fail)=>observe(config,s=>next(s.exists()?s.data():defaultConfig()),fail);
export const watchProducts=(onlyVisible,next,fail)=>observe(onlyVisible?query(products,where('visible','==',true)):products,s=>next(s.docs.map(x=>({...x.data(),id:x.id})).sort((a,b)=>a.name.localeCompare(b.name,'ru')||a.id.localeCompare(b.id))),fail);
export const saveConfig=patch=>setDoc(config,{...patch,updatedAt:serverTimestamp()},{merge:true});
export const saveProduct=(id,data)=>id?updateDoc(doc(products,id),{...data,updatedAt:serverTimestamp()}):addDoc(products,{...data,updatedAt:serverTimestamp()});
export const toggleProduct=(id,visible)=>updateDoc(doc(products,id),{visible,updatedAt:serverTimestamp()});
export const points=n=>n+' '+(n%100>=11&&n%100<=14?'бонусов':n%10===1?'бонус':n%10>=2&&n%10<=4?'бонуса':'бонусов');
export function picture(src){
 if(!src||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src))return null;
 const img=document.createElement('img');img.alt='';img.src=src;img.decoding='async';return img;
}
