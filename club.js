import { app } from './fb.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDocFromServer, onSnapshot, addDoc, collection, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {mountClubHomeContent} from './club-home-content.js';
import {mountClubForum} from './club-forum.js?v=1';
import {mountClubChat} from './club-chat.js?v=2';
import {mountClubVideos} from './club-videos.js?v=3';
import {mountClubEvents} from './club-events.js?v=2';
import { attachPhoneMask, validPhone } from './phone.js';
import { loginEmail, loginRouteId, validLogin, validName, activeMember, clubRole, clubRoleLabels, clubCanEdit, clubCanManage } from './club-model.js?v=4';
const memberApp=initializeApp(app.options,'alzhelisa-club');
const auth=getAuth(memberApp), db=getFirestore(memberApp);
const $=id=>document.getElementById(id),login=$('clubLogin'),apply=$('clubApply'),toggle=$('clubApplyToggle'),gate=$('clubGate'),member=$('clubMember'),loginBtn=$('clubSignIn');
const name=apply.elements.name,phone=attachPhoneMask(apply.elements.phone);
let generation=0,stopProfile=null,loginBusy=false,applyBusy=false;
const enter=$('clubEnter'),back=$('clubBackToLogin');
const stages={entrance:$('clubEntrance'),login:$('clubLoginStage'),application:apply};
let stage='entrance',transitionID=0,transitioning=false;
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function setStage(next,animate=true){
 ++transitionID;transitioning=false;stage=next;
 for(const [key,node] of Object.entries(stages)){
  node.hidden=key!==next;node.classList.remove('stage-exit','stage-enter');
  if(key===next&&animate)node.classList.add('stage-enter');
 }
 gate.dataset.mode=next;
}
function revealStage(next,focus=false){
 if(transitioning||stage===next)return;
 const old=stages[stage],token=++transitionID;transitioning=true;
 const finish=()=>{
  if(token!==transitionID)return;
  setStage(next,true);
  if(focus&&next==='login')login.elements.login.focus({preventScroll:true});
  if(focus&&next==='application')name.focus({preventScroll:true});
 };
 old.classList.remove('stage-enter');old.classList.add('stage-exit');
 let timeout;const complete=e=>{if(e&&e.target!==old)return;old.removeEventListener('animationend',complete);clearTimeout(timeout);finish()};
 old.addEventListener('animationend',complete);
 timeout=setTimeout(complete,reducedMotion()?1000:1400);
}
enter.addEventListener('click',e=>revealStage('login',e.detail===0));
$('clubBackToEntrance').addEventListener('click',()=>{if(!loginBusy){login.elements.password.value='';loginMsg('');revealStage('entrance')}});
toggle.addEventListener('click',e=>{if(loginBusy)return;login.elements.password.value='';loginMsg('');applyMsg('');revealStage('application',e.detail===0)});
back.addEventListener('click',e=>{if(!applyBusy)revealStage('login',e.detail===0)});
setStage('entrance',true);
function msg(el,value,error=false){el.textContent=value;el.classList.toggle('error',error)}
const loginMsg=(v,e)=>msg($('clubLoginMessage'),v,e),applyMsg=(v,e)=>msg($('clubApplyMessage'),v,e);
// Private sections are distinct hash-routed pages inside the verified member
// shell. No personal data or protected content is included in the public HTML.
const pageTitles={home:'Главная',videos:'Видеотека',events:'События клуба',chat:'Общение',forum:'Форум',profile:'Личный кабинет'};
const publicNodes=[$('clubPublicTop'),$('clubPublicPicture'),$('clubPublicContent'),$('clubPublicFooter')].filter(Boolean);
const privatePages=[...member.querySelectorAll('[data-club-page]')];
const navLinks=[...member.querySelectorAll('[data-club-nav]')];
let memberVerified=false;
const videos=mountClubVideos({db,root:member});
const events=mountClubEvents({db,root:member});
const chat=mountClubChat({db,root:member});
const forum=mountClubForum({db,root:member});
const homeContent=mountClubHomeContent({db,root:member});
function requestedPage(){const key=location.hash.slice(1);return Object.hasOwn(pageTitles,key)?key:'home'}
function renderMemberPage(scroll=false){
 if(!memberVerified||member.hidden)return;
 const key=requestedPage();
 videos.setVisible(key==='videos');events.setVisible(key==='events');chat.setMode(key);forum.setVisible(key==='forum');
 for(const section of privatePages)section.hidden=section.dataset.clubPage!==key;
 for(const link of navLinks){if(link.dataset.clubNav===key)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}
 document.title=pageTitles[key]+' · Alzhelisa — Женский клуб';
 if(scroll)window.scrollTo(0,0);
}
window.addEventListener('hashchange',()=>renderMemberPage(true));
function renderMemberData(data){
 chat.setIdentity(data,auth.currentUser?.uid);forum.setIdentity(data,auth.currentUser?.uid);
 const first=String(data.firstName||'').trim();
 $('clubMemberName').textContent=first?'Добро пожаловать, '+first+'!':'Добро пожаловать в клуб!';
 $('clubProfileName').textContent=first||'—';
 const role=clubRole(data);$('clubProfileRole').textContent=clubRoleLabels[role];
 member.dataset.clubRole=role;
 member.classList.toggle('club-can-edit',clubCanEdit(data));
 member.classList.toggle('club-can-manage',clubCanManage(data));videos.manage(clubCanManage(data));events.manage(clubCanManage(data));
 const entered=data.invitedAt??(!('clientId' in data)?data.createdAt:null);
 let date='';try{if(entered?.toDate)date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:'Asia/Yekaterinburg'}).format(entered.toDate())}catch{}
 $('clubProfileDate').textContent=date;$('clubProfileDateRow').hidden=!date;
}
function closeMember(){
 memberVerified=false;homeContent.clear();forum.clear();chat.clear();videos.clear();videos.manage(false);events.clear();events.manage(false);member.hidden=true;gate.hidden=false;
 delete member.dataset.clubRole;member.classList.remove('club-can-edit','club-can-manage');$('clubProfileRole').textContent='';
 for(const item of publicNodes)item.hidden=false;
 for(const section of privatePages)section.hidden=true;
 for(const link of navLinks)link.removeAttribute('aria-current');
 document.body.classList.remove('club-authenticated');document.title='Alzhelisa — Женский клуб';
 $('clubMemberName').textContent='';$('clubProfileName').textContent='';$('clubProfileDate').textContent='';$('clubProfileDateRow').hidden=true;
}
function revealMember(data){
 memberVerified=true;homeContent.start();renderMemberData(data);gate.hidden=true;
 for(const item of publicNodes)item.hidden=true;
 document.body.classList.add('club-authenticated');member.hidden=false;
 renderMemberPage(true);login.reset();loginMsg('');apply.reset();phone.value='+7';setStage('entrance',false);
}
async function rejectAccess(){closeMember();setStage('login',true);loginMsg('Вход недоступен. Проверьте данные или обратитесь к администратору.',true);try{await signOut(auth)}catch{}}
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
   if(!activeMember(s,user))void rejectAccess();else if(memberVerified&&!member.hidden)renderMemberData(s.data());
  },()=>{if(token===generation)void rejectAccess()});
 }catch{if(token===generation)await rejectAccess()}
}
async function init(){
 try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,u=>{void observe(u)});loginBtn.disabled=false}
 catch{loginMsg('Не удалось подключиться. Обновите страницу.',true)}
}
void init();
login.addEventListener('submit',async e=>{
 e.preventDefault();if(loginBusy||stage!=='login'||transitioning)return;
 if(!validLogin(login.elements.login.value)){loginMsg('Проверьте логин.',true);return}
 loginBusy=true;loginBtn.disabled=true;toggle.disabled=true;loginMsg('Входим…');
 try{const value=login.elements.login.value;const route=await getDocFromServer(doc(db,'clubLoginRoutes',await loginRouteId(value)));await signInWithEmailAndPassword(auth,loginEmail(value,route.exists()?route.data().suffix:''),login.elements.password.value);login.elements.password.value=''}
 catch{loginMsg('Не удалось войти. Проверьте логин и пароль или обратитесь к администратору.',true);login.elements.password.value=''}
 finally{loginBusy=false;loginBtn.disabled=false;toggle.disabled=false}
});
$('clubLogout').addEventListener('click',async()=>{closeMember();history.replaceState(null,'',location.pathname+location.search);try{await signOut(auth);setStage('entrance',true);loginMsg('')}catch{setStage('login',true);loginMsg('Не удалось завершить сеанс. Обновите страницу.',true)}});
apply.addEventListener('submit',async e=>{
 e.preventDefault();if(applyBusy||stage!=='application'||transitioning)return;
 if(!validName(name.value)||!validPhone(phone.value)){applyMsg('Заполните имя и телефон.',true);return}
 if(apply.elements.website.value)return;
 applyBusy=true;const btn=apply.querySelector('button[type=submit]');btn.disabled=true;back.disabled=true;applyMsg('Отправляем заявку…');
 try{
  await addDoc(collection(db,'clubApplications'),{name:name.value.trim(),phone:phone.value,status:'new',createdAt:serverTimestamp()});
  apply.reset();phone.value='+7';applyMsg('Заявка отправлена. Алёна свяжется с вами после рассмотрения.');
 }catch{applyMsg('Не удалось отправить заявку. Попробуйте ещё раз.',true)}
 finally{applyBusy=false;btn.disabled=false;back.disabled=false}
});
