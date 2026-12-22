import { app } from './fb.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDocFromServer, onSnapshot, addDoc, collection, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { attachPhoneMask, validPhone } from './phone.js';
import { loginEmail, validLogin, validName, activeMember } from './club-model.js';
const memberApp=initializeApp(app.options,'alzhelisa-club');
const auth=getAuth(memberApp), db=getFirestore(memberApp);
const $=id=>document.getElementById(id),login=$('clubLogin'),apply=$('clubApply'),toggle=$('clubApplyToggle'),gate=$('clubGate'),member=$('clubMember'),loginBtn=$('clubSignIn');
const name=apply.elements.name,phone=attachPhoneMask(apply.elements.phone);
let generation=0,stopProfile=null,loginBusy=false,applyBusy=false;
function msg(el,value,error=false){el.textContent=value;el.classList.toggle('error',error)}
const loginMsg=(v,e)=>msg($('clubLoginMessage'),v,e),applyMsg=(v,e)=>msg($('clubApplyMessage'),v,e);
function closeMember(){gate.hidden=false;member.hidden=true;$('clubMemberName').textContent=''}
function revealMember(data){gate.hidden=true;member.hidden=false;$('clubMemberName').textContent=data.firstName?('Рады вам, '+data.firstName+'!'):'';login.reset();loginMsg('');apply.reset();phone.value='+7';apply.hidden=true;apply.classList.remove('open');toggle.setAttribute('aria-expanded','false')}
async function rejectAccess(){closeMember();loginMsg('Вход недоступен. Проверьте данные или обратитесь к администратору.',true);try{await signOut(auth)}catch{}}
async function observe(user){
 const token=++generation;stopProfile?.();stopProfile=null;closeMember();
 if(!user)return;
 try{
  const ref=doc(db,'clubMembers',user.uid),snap=await getDocFromServer(ref);
  if(token!==generation)return;
  if(!activeMember(snap,user)){await rejectAccess();return}
  revealMember(snap.data());
  stopProfile=onSnapshot(ref,{includeMetadataChanges:true},s=>{
   if(token!==generation||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
   if(!activeMember(s,user))void rejectAccess();else if(!member.hidden)$('clubMemberName').textContent='Рады вам, '+s.data().firstName+'!';
  },()=>{if(token===generation)void rejectAccess()});
 }catch{if(token===generation)await rejectAccess()}
}
async function init(){
 try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,u=>{void observe(u)});loginBtn.disabled=false;toggle.disabled=false}
 catch{loginMsg('Не удалось подключиться. Обновите страницу.',true);toggle.disabled=false}
}
void init();
login.addEventListener('submit',async e=>{
 e.preventDefault();if(loginBusy)return;
 if(!validLogin(login.elements.login.value)){loginMsg('Проверьте логин.',true);return}
 loginBusy=true;loginBtn.disabled=true;loginMsg('Входим…');
 try{await signInWithEmailAndPassword(auth,loginEmail(login.elements.login.value),login.elements.password.value);login.elements.password.value=''}
 catch{loginMsg('Не удалось войти. Проверьте логин и пароль или обратитесь к администратору.',true);login.elements.password.value=''}
 finally{loginBusy=false;loginBtn.disabled=false}
});
$('clubLogout').addEventListener('click',async()=>{try{await signOut(auth);loginMsg('')}catch{closeMember();loginMsg('Не удалось завершить сеанс. Обновите страницу.',true)}});
toggle.addEventListener('click',()=>{
 const open=apply.hidden;apply.hidden=!open;apply.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));
 if(open){applyMsg('');if(!matchMedia('(prefers-reduced-motion: reduce)').matches)apply.scrollIntoView({behavior:'smooth',block:'nearest'});else apply.scrollIntoView({block:'nearest'})}
});
apply.addEventListener('submit',async e=>{
 e.preventDefault();if(applyBusy)return;
 if(!validName(name.value)||!validPhone(phone.value)||!apply.elements.consent.checked){applyMsg('Заполните имя, телефон и отметку согласия.',true);return}
 if(apply.elements.website.value)return;
 applyBusy=true;const btn=apply.querySelector('button[type=submit]');btn.disabled=true;applyMsg('Отправляем заявку…');
 try{
  await addDoc(collection(db,'clubApplications'),{name:name.value.trim(),phone:phone.value,consent:true,status:'new',createdAt:serverTimestamp()});
  apply.reset();phone.value='+7';applyMsg('Заявка отправлена. Алёна свяжется с вами после рассмотрения.');
 }catch{applyMsg('Не удалось отправить заявку. Попробуйте ещё раз.',true)}
 finally{applyBusy=false;btn.disabled=false}
});
