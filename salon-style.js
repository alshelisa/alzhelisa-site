import {db} from './fb.js';
import {doc,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const normalize = value => value === 'strict' ? 'strict' : 'cozy';
const apply = value => {
  const style=normalize(value);
  document.documentElement.dataset.siteStyle=style;
  try { localStorage.setItem('alzhelisa-public-style-v1',style); } catch {}
};
// A single public setting shared by the salon and gifts, not the club.
onSnapshot(doc(db,'settings','siteStyle'),{includeMetadataChanges:true},snapshot=>{
  if(snapshot.metadata.fromCache) return;
  apply(snapshot.data()?.style);
},()=>{ /* keep the last confirmed style or the default cozy appearance */ });
