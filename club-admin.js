import { app,db,auth as adminAuth } from './fb.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth,setPersistence,inMemoryPersistence,createUserWithEmailAndPassword,signOut,deleteUser } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, collection, onSnapshot, getDocFromServer, runTransaction, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { normalizeLogin,validLogin,loginEmail,validName,fullName } from './club-model.js';
const ADMIN='admin@alzhelisa.ru';
const provisionAuth=getAuth(initializeApp(app.options,'alzhelisa-club-provisioning'));
const provisioningReady=setPersistence(provisionAuth,inMemoryPersistence);
const allowed=()=>adminAuth.currentUser?.email===ADMIN;
const dateText=t=>t?.toDate?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Yekaterinburg'}).format(t.toDate()):'';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(label,onClick,cls='ghost')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',onClick);return b};
export function mountClubAdmin(host,badge,workspaceBadge=null){
 const setBadge=n=>{for(const item of [badge,workspaceBadge])if(item){item.textContent=String(n);item.classList.toggle('hidden',!n)}};
 const $=id=>host.querySelector('#'+id),form=$('clubMemberForm'),save=$('clubSaveMember'),add=$('clubAddMember');
 const fields=form.elements;
 const appList=$('clubApplicationsList'),memberList=$('clubMembersList');
 let applications=[],members=[],stopA=null,stopM=null,appReady=false,memberReady=false,appError=false,memberError=false,editing=null,application=null,busy=false,dirty=false,epoch=0;
 const status=(v,e=false)=>{const node=$('clubAdminMessage');node.textContent=v;node.style.color=e?'#ffc2a8':''};
 const formStatus=(v,e=false)=>{const node=$('clubFormMessage');node.textContent=v;node.style.color=e?'#ffc2a8':''};
 const setBusy=v=>{busy=v;save.disabled=v;add.disabled=v;for(const f of Array.from(form.querySelectorAll('input')))f.disabled=v;fields.login.disabled=v||!!editing;$('clubCancelMember').disabled=v};
 function release(){
  form.reset();form.hidden=true;editing=null;application=null;dirty=false;fields.password.required=false;fields.login.disabled=false;formStatus('');setBusy(false);
 }
 function requestLeave(next){
  if(busy){status('Дождитесь завершения сохранения.');return}
  if(dirty&&!form.hidden&&!confirm('Есть несохранённые изменения. Закрыть форму?'))return;
  release();next();
 }
 function openForm(m=null,a=null){
  requestLeave(()=>{
   editing=m;application=a;form.hidden=false;form.reset();dirty=false;
   $('clubFormTitle').textContent=m?'Редактировать участницу':'Создать участницу';
   $('clubApplicationContext').hidden=!a;if(a)$('clubApplicationContext').textContent='Заявка: '+a.name+' · '+a.phone;
   $('clubPasswordLabel').hidden=!!m;$('clubPasswordHint').hidden=!!m;fields.password.required=!m;
   if(m){fields.lastName.value=m.lastName;fields.firstName.value=m.firstName;fields.middleName.value=m.middleName||'';fields.login.value=m.login}
   else if(a)fields.firstName.value=a.name;
   fields.login.disabled=!!m;save.textContent=m?'Сохранить':'Создать участницу';formStatus('');form.scrollIntoView({behavior:'smooth',block:'nearest'});fields.lastName.focus();
  });
 }
 function displayLoading(target,text){target.replaceChildren(el('p',text,'club-admin-muted'))}
 function renderApplications(){
  if(!appReady){displayLoading(appList,appError?'Не удалось загрузить заявки.':'Загрузка заявок…');return}
  const filter=$('clubAppFilter').value,shown=applications.filter(a=>filter==='all'||a.status===filter).sort((a,b)=>(b.createdAt?.seconds??0)-(a.createdAt?.seconds??0));
  if(!shown.length){displayLoading(appList,'Заявок нет.');return}
  appList.replaceChildren(...shown.map(a=>{
   const row=el('div',null,'club-admin-row'),info=el('div'),actions=el('div',null,'club-admin-actions');
   info.append(el('span',({new:'Новая',approved:'Одобрена',rejected:'Отклонена'})[a.status]||'—','club-admin-status'),el('h4',a.name));
   const p=el('p',null,'client-sub');p.append(el('span',a.phone,'club-admin-phone'),document.createTextNode(' · '+dateText(a.createdAt)));info.append(p);
   if(a.status==='new'){
    actions.append(button('Пригласить',()=>openForm(null,a),''),button('Отклонить',()=>void moderate(a)));
   }
   row.append(info,actions);return row;
  }));
 }
 function renderMembers(){
  if(!memberReady){displayLoading(memberList,memberError?'Не удалось загрузить участниц.':'Загрузка участниц…');return}
  const q=$('clubMemberSearch').value.trim().toLowerCase(),shown=members.filter(m=>!q||(fullName(m)+' '+m.login).toLowerCase().includes(q)).sort((a,b)=>fullName(a).localeCompare(fullName(b),'ru'));
  if(!shown.length){displayLoading(memberList,'Участниц нет.');return}
  memberList.replaceChildren(...shown.map(m=>{
   const row=el('div',null,'club-admin-row'),info=el('div'),actions=el('div',null,'club-admin-actions');
   info.append(el('span',m.active?'Доступ открыт':'Доступ закрыт','club-admin-status'),el('h4',fullName(m)),el('p','Логин: '+m.login));
   actions.append(button('Редактировать',()=>openForm(m)),button(m.active?'Заблокировать':'Разблокировать',()=>void changeAccess(m)));
   row.append(info,actions);return row;
  }));
 }
 async function moderate(a){if(!allowed()||busy||!confirm('Отклонить заявку '+a.name+'?'))return;status('Сохраняем…');
  try{await runTransaction(db,async tx=>{const ref=doc(db,'clubApplications',a.id),s=await tx.get(ref);if(!s.exists()||s.data().status!=='new')throw Error('club/changed');tx.update(ref,{status:'rejected',reviewedAt:serverTimestamp()})});status('Заявка отклонена.')}
  catch{status('Не удалось изменить заявку. Обновите список.',true)}
 }
 async function changeAccess(m){if(!allowed()||busy||!confirm((m.active?'Закрыть':'Открыть')+' доступ для '+fullName(m)+'?'))return;status('Сохраняем…');
  try{await runTransaction(db,async tx=>{const ref=doc(db,'clubMembers',m.id),s=await tx.get(ref);if(!s.exists()||s.data().active!==m.active)throw Error('club/changed');tx.update(ref,{active:!m.active,updatedAt:serverTimestamp()})});status(m.active?'Доступ закрыт.':'Доступ открыт.')}
  catch{status('Не удалось изменить доступ.',true)}
 }
 form.addEventListener('input',()=>{dirty=true});
 add.addEventListener('click',()=>{if(allowed())openForm()});
 $('clubCancelMember').addEventListener('click',()=>requestLeave(()=>{}));
 $('clubAppFilter').addEventListener('change',renderApplications);
 $('clubMemberSearch').addEventListener('input',renderMembers);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!allowed())return;
  const firstName=fields.firstName.value.trim(),lastName=fields.lastName.value.trim(),middleName=fields.middleName.value.trim(),login=normalizeLogin(fields.login.value),password=fields.password.value;
  if(!validName(firstName)||!validName(lastName)||middleName.length>60||!validLogin(login)||(!editing&&(password.length<8||password.length>128))){formStatus('Проверьте ФИО, логин (латиница, 3–32 символа) и пароль от 8 символов.',true);return}
  const formEpoch=epoch,existing=editing,selectedApp=application;setBusy(true);formStatus('Сохраняем…');
  let created=null,committed=false;
  try{
   if(existing){
    await updateDoc(doc(db,'clubMembers',existing.id),{firstName,lastName,middleName,updatedAt:serverTimestamp()});
    committed=true;
   }else{
    await provisioningReady;await signOut(provisionAuth);
    if(!allowed()||formEpoch!==epoch)throw Error('club/session');
    if(selectedApp){const check=await getDocFromServer(doc(db,'clubApplications',selectedApp.id));if(!check.exists()||check.data().status!=='new')throw Error('club/changed')}
    created=(await createUserWithEmailAndPassword(provisionAuth,loginEmail(login),password)).user;
    if(!allowed()||formEpoch!==epoch)throw Error('club/session');
    await runTransaction(db,async tx=>{
     const ref=doc(db,'clubMembers',created.uid);
     const before=await tx.get(ref);
     if(before.exists())throw Error('club/changed');
     let appRef=null;
     if(selectedApp){appRef=doc(db,'clubApplications',selectedApp.id);const a=await tx.get(appRef);if(!a.exists()||a.data().status!=='new')throw Error('club/changed')}
     tx.set(ref,{firstName,lastName,middleName,login,active:true,applicationId:selectedApp?.id||'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
     if(appRef)tx.update(appRef,{status:'approved',memberUid:created.uid,reviewedAt:serverTimestamp()});
    });
    committed=true;
   }
   if(formEpoch===epoch){release();status(existing?'Данные участницы сохранены.':'Участница создана. Логин: '+login+'. Передайте ей назначенный пароль лично.')}
  }catch(err){
   // If commit status is uncertain, never delete a potentially approved identity.
   if(created&&!committed){
    try{if(allowed()){const s=await getDocFromServer(doc(db,'clubMembers',created.uid));if(s.exists())committed=true;else await deleteUser(created)}}catch{}
   }
   if(formEpoch===epoch){
    const code=err.code||err.message;
    if(committed){release();status('Участница создана. Логин: '+login+'.');}
    else formStatus(code==='auth/email-already-in-use'?'Этот логин уже занят. Выберите другой.':code==='club/changed'?'Заявка или карточка уже изменена.':'Не удалось сохранить. Проверьте подключение и данные. Пароль не сохранён в базе.',true)
   }
  }finally{try{await signOut(provisionAuth)}catch{};if(formEpoch===epoch)setBusy(false)}
 });
 function start(){
  if(!allowed()||stopA||stopM)return;
  const token=++epoch;appReady=false;memberReady=false;appError=false;memberError=false;renderApplications();renderMembers();
  stopA=onSnapshot(collection(db,'clubApplications'),{includeMetadataChanges:true},s=>{
   if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;applications=s.docs.map(d=>({id:d.id,...d.data()}));appReady=true;const n=applications.filter(x=>x.status==='new').length;setBadge(n);renderApplications();
  },()=>{if(token===epoch){appReady=false;appError=true;renderApplications()}});
  stopM=onSnapshot(collection(db,'clubMembers'),{includeMetadataChanges:true},s=>{
   if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;members=s.docs.map(d=>({id:d.id,...d.data()}));memberReady=true;renderMembers();
  },()=>{if(token===epoch){memberReady=false;memberError=true;renderMembers()}});
 }
 function clear(){epoch++;stopA?.();stopM?.();stopA=null;stopM=null;applications=[];members=[];appReady=false;memberReady=false;appError=false;memberError=false;setBadge(0);release();appList.replaceChildren();memberList.replaceChildren();status('')}
 return{start,clear,requestLeave};
}
