import { app,db,auth as adminAuth } from './fb.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth,setPersistence,inMemoryPersistence,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,deleteUser,updatePassword } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc,collection,onSnapshot,getDocFromServer,runTransaction,serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { normalizeLogin,validLogin,loginEmail,fullName } from './club-model.js?v=2';
import { deriveClubKey,sealClubSecret,openClubSecret,vaultMarker,randomClubPassword,validClubPassword,newAdminClubKey,importAdminClubKey } from './club-vault.js?v=3';
import { buildClubInvitation,showClubInvitation } from './club-invitation.js';
const ADMIN='admin@alzhelisa.ru';
const provisionAuth=getAuth(initializeApp(app.options,'alzhelisa-club-provisioning'));
const provisioningReady=setPersistence(provisionAuth,inMemoryPersistence);
const allowed=()=>adminAuth.currentUser?.email===ADMIN;
const dateText=t=>t?.toDate?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeZone:'Asia/Yekaterinburg'}).format(t.toDate()):'—';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(label,onClick,cls='ghost')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',onClick);return b};
const field=(name,input)=>{const n=el('label',name);n.append(input);return n};
const input=(value='',type='text')=>{const e=el('input');e.type=type;e.value=value;e.autocomplete='off';e.spellcheck=false;return e};
const normalPhone=p=>{const d=String(p||'').replace(/\D/g,'');return d.length===10?'+7'+d:/^[78]\d{10}$/.test(d)?'+7'+d.slice(1):''};
const profileName=p=>[p.lastName,p.name,p.patronymic].filter(Boolean).join(' ');
const nameProjection=p=>({firstName:p.name,lastName:p.lastName||'',middleName:p.patronymic||''});
const invited=m=>!!m&&(m.invitedAt!=null||!('clientId' in m));
const active=m=>invited(m)&&m.active===true;
const memberStatus=m=>!m?'Не состоит в клубе':!invited(m)?'Ожидает приглашения':m.active?'Участница клуба':'Доступ заблокирован';
const appRef=id=>doc(db,'clubApplications',id), memberRef=id=>doc(db,'clubMembers',id), clientRef=id=>doc(db,'clients',id);
const linkRef=id=>doc(db,'clubClientLinks',id), secretRef=id=>doc(db,'clubCredentials',id), verifierRef=()=>doc(db,'clubVault','main'), adminKeyRef=()=>doc(db,'clubVault','adminKey');
const legacyContext=(id,uid)=>'club-credential:'+id+':'+uid;
const secretContext=(id,uid)=>'club-credential:v2:'+id+':'+uid;
const crownPaths=['M32 6c-4 6-4 14 0 22 4-8 4-16 0-22z','M32 28C26 26 20 20 19 11c6 1 10 5 13 11','M32 28c6-2 12-8 13-17-6 1-10 5-13 11','M32 28c-8 0-16-3-22-9 3-1 6-1 9 0M32 28c8 0 16-3 22-9-3-1-6-1-9 0','M14 34h36'];
export function clubCrown(){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 64 40');svg.setAttribute('class','club-crown');svg.setAttribute('role','img');svg.setAttribute('aria-label','Участница клуба');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2.1');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
 for(const d of crownPaths){const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p)}return svg;
}
export function mountClubAdmin(host,badge,workspaceBadge=null){
 const $=id=>host.querySelector('#'+id),appList=$('clubApplicationsList'),memberList=$('clubMembersList'),add=$('clubAddMember');
 let api=null,applications=[],members=[],stopA=null,stopM=null,appReady=false,memberReady=false,appError=false,memberError=false,epoch=0,busy=false,draft=null,vaultKey=null,vaultVersion=0,invitationDialog=null,vaultPromise=null,legacyKey=null;
 let preferred=new Map();
 const status=(v,e=false)=>{const node=$('clubAdminMessage');node.textContent=v;node.style.color=e?'#ffc2a8':''};
 const setBadge=n=>{for(const item of [badge,workspaceBadge])if(item){item.textContent=String(n);item.classList.toggle('hidden',!n)}};
 const byClient=id=>members.find(m=>m.clientId===id&&!m.replacedBy)||null;
 const catalog=()=>api?.catalog?.()??{ready:false,profiles:[]};
 const getProfile=id=>catalog().profiles.find(p=>p.id===id);
 function updateLocal(m){members=members.filter(x=>x.id!==m.id).concat(m);renderMembers();renderApplications();api?.changed?.()}
 function notify(){renderApplications();renderMembers();refreshCard();api?.changed?.()}
 function setClientApi(value){api=value}
 function requestLeave(next){
  if(busy||draft?.busy){if(draft){draft.message='Дождитесь завершения сохранения.';drawCard(draft)}else status('Дождитесь завершения сохранения.');return}
  if(draft?.dirty&&!confirm('Есть несохранённые данные клуба. Выйти без сохранения?'))return;
  if(invitationDialog?.open)invitationDialog.close();
  draft=null;next();
 }
 function refreshCard(){if(draft&&!draft.dirty&&!draft.busy){drawCard(draft);loadPassword(draft)}}
 function onClients(){renderApplications();renderMembers();if(draft){const p=getProfile(draft.id);if(p)draft.profile=p}}
 // Firebase admin access alone retrieves/provisions the encryption key.
 // Never restrict new client fields because of stale local/browser storage.
 function ensureVault(){
  if(!allowed())return Promise.reject(Error('Войдите в админку.'));
  if(vaultKey)return Promise.resolve(vaultKey);
  if(vaultPromise)return vaultPromise;
  const token=epoch,userId=adminAuth.currentUser.uid;
  const work=(async()=>{
   let snap=await getDocFromServer(adminKeyRef());
   if(!snap.exists()){
    const candidate=newAdminClubKey();
    await runTransaction(db,async tx=>{
     const existing=await tx.get(adminKeyRef());
     if(!existing.exists())tx.set(adminKeyRef(),{key:candidate,version:2,createdAt:serverTimestamp()});
    });
    snap=await getDocFromServer(adminKeyRef());
   }
   if(!snap.exists()||snap.data().version!==2)throw Error('Не удалось загрузить данные клуба.');
   const key=await importAdminClubKey(snap.data().key);
   if(token!==epoch||!allowed()||adminAuth.currentUser.uid!==userId)throw Error('Сеанс изменился.');
   vaultKey=key;vaultVersion++;
   if(draft&&!draft.busy&&!draft.dirty){draft.loadedUid=null;drawCard(draft);loadPassword(draft)}
   return key;
  })();
  vaultPromise=work;
  work.finally(()=>{if(vaultPromise===work)vaultPromise=null}).catch(()=>{});
  return work;
 }
 // Backward compatibility: a previous v1 encryption key may be derived from
 // a normal successful admin sign-in, but new cards never depend on it.
 async function unlockFromLogin(secret){
  if(!allowed())return;
  const token=epoch,userId=adminAuth.currentUser.uid;
  try{
   const old=await getDocFromServer(verifierRef());if(!old.exists())return;
   const key=await deriveClubKey(secret,userId);
   if(await openClubSecret(key,old.data(),'vault-verifier:'+userId)!==vaultMarker||token!==epoch||!allowed())return;
   legacyKey=key;
   if(draft&&!draft.dirty&&!draft.busy&&draft.secretState==='missing'){draft.loadedUid=null;loadPassword(draft)}
  }catch{/* Old member password can be verified once instead; new cards unaffected. */}
 }
 async function loadPassword(d){
  const m=byClient(d.id);if(!m||d!==draft||d.busy||d.dirty)return;
  if(d.loadedUid===m.id&&d.loadedVersion===vaultVersion&&d.secretState!=='loading')return;
  if(d.secretState==='loading')return;
  d.loadedUid=m.id;d.loadedVersion=vaultVersion;d.secretState='loading';d.password='';drawCard(d);
  const token=epoch;
  try{
   const key=await ensureVault();
   const s=await getDocFromServer(secretRef(d.id));if(d!==draft||token!==epoch)return;
   d.loadedVersion=vaultVersion;
   if(!s.exists()){d.secretState='missing';d.password=''}
   else{
    const previous=s.data();
    if(previous.memberUid!==m.id)throw Error('Связь аккаунта изменилась.');
    if(previous.version===2)d.password=await openClubSecret(key,previous,secretContext(d.id,m.id));
    else if(previous.version===1){
     if(!legacyKey){d.secretState='missing';d.message='Введите ранее назначенный пароль участницы один раз для переноса.';drawCard(d);return}
     try{d.password=await openClubSecret(legacyKey,previous,legacyContext(d.id,m.id))}
     catch{d.secretState='missing';d.message='Введите ранее назначенный пароль участницы один раз для переноса.';drawCard(d);return}
     const sealed=await sealClubSecret(key,d.password,secretContext(d.id,m.id));
     await runTransaction(db,async tx=>{const existing=await tx.get(secretRef(d.id));if(existing.exists()&&existing.data().version===1)tx.update(secretRef(d.id),{...sealed,version:2})});
    }else throw Error('Неизвестный формат пароля.');
    if(d!==draft||token!==epoch)return;d.secretState='ready';
   }
  }catch(e){if(d!==draft||token!==epoch)return;d.secretState='error';d.message='Не удалось загрузить сохранённый пароль. '+(e.message||'');}
  drawCard(d);
 }
 async function pickApplication(a,create=false){
  if(!allowed()||busy||!api)return;
  if(a.clientId){preferred.set(a.clientId,a.id);api.open(a.clientId,'applications');return}
  const id=await (create?api.create({name:a.name,phone:a.phone}):api.pick({name:a.name,phone:a.phone}));if(!id||!allowed())return;
  busy=true;status('Сохраняю привязку…');
  try{await runTransaction(db,async tx=>{
    const [s,p]=await Promise.all([tx.get(appRef(a.id)),tx.get(clientRef(id))]);
    if(!s.exists()||s.data().status!=='new'||!p.exists())throw Error('Заявка или карточка изменилась.');
    if(s.data().clientId&&s.data().clientId!==id)throw Error('Заявку уже привязали в другом окне.');
    if(!s.data().clientId)tx.update(appRef(a.id),{clientId:id,linkedAt:serverTimestamp()});
   });
   a.clientId=id;preferred.set(id,a.id);status('Карточка привязана.');renderApplications();api.open(id,'applications');
  }catch(e){status(e.message||'Не удалось привязать карточку.',true)}finally{busy=false}
 }
 async function linkLegacy(m){
  if(busy||!api)return;
  const a=applications.find(a=>a.id===m.applicationId);
  const source={name:fullName(m),phone:a?.phone||''};
  const id=await api.pick(source);if(!id||!allowed())return;
  busy=true;
  try{await runTransaction(db,async tx=>{
   const [ms,cs,ls]=await Promise.all([tx.get(memberRef(m.id)),tx.get(clientRef(id)),tx.get(linkRef(id))]);
   if(!ms.exists()||ms.data().clientId||!cs.exists()||ls.exists())throw Error('Карточка уже связана с аккаунтом или данные изменены.');
   tx.set(linkRef(id),{memberUid:m.id,createdAt:serverTimestamp()});
   tx.update(memberRef(m.id),{clientId:id,invitedAt:ms.data().createdAt,...nameProjection(cs.data()),updatedAt:serverTimestamp()});
  });updateLocal({...m,clientId:id,invitedAt:m.createdAt,...nameProjection(getProfile(id)||{name:m.firstName,lastName:m.lastName,patronymic:m.middleName})});api.open(id,'members')}
  catch(e){status(e.message||'Не удалось привязать старый аккаунт.',true)}finally{busy=false}
 }
 function renderApplications(){
  if(!appReady){appList.replaceChildren(el('p',appError?'Не удалось загрузить заявки.':'Загрузка заявок…','club-admin-muted'));return}
  const filter=$('clubAppFilter').value,shown=applications.filter(a=>filter==='all'||a.status===filter).sort((a,b)=>(b.createdAt?.seconds??0)-(a.createdAt?.seconds??0));
  if(!shown.length){appList.replaceChildren(el('p','Заявок нет.','club-admin-muted'));return}
  const c=catalog();
  appList.replaceChildren(...shown.map(a=>{
   const row=el('div',null,'club-admin-row'),info=el('div'),actions=el('div',null,'club-admin-actions'),p=el('p',null,'client-sub');
   info.append(el('span',({new:'Новая',approved:'Одобрена',rejected:'Отклонена'})[a.status]||'—','club-admin-status'),el('h4',a.name));
   p.append(el('span',a.phone,'club-admin-phone'),document.createTextNode(' · '+dateText(a.createdAt)));info.append(p);
   const chosen=a.clientId&&getProfile(a.clientId);
   if(chosen){const m=byClient(chosen.id);info.append(el('p','Карточка: '+profileName(chosen)+(m?' · '+memberStatus(m):'')));actions.append(button('Открыть карточку',()=>{preferred.set(chosen.id,a.id);api.open(chosen.id,'applications')},''))}
   if(a.status==='new'){
    if(!a.clientId){
     const same=c.ready?c.profiles.filter(p=>normalPhone(p.phone)===normalPhone(a.phone)):[];
     info.append(el('p',c.ready?(same.length?'Совпадений по телефону: '+same.length:'Совпадений по телефону нет'):'Сверяю номера с общей базой…','club-admin-muted'));
     const link=button('Привязать карточку',()=>void pickApplication(a),same.length?'':'ghost'),create=button('Создать карточку',()=>void pickApplication(a,true),same.length?'ghost':'');link.disabled=create.disabled=!c.ready||!memberReady;actions.append(link,create);
    }
    actions.append(button('Отклонить',()=>void moderate(a)));
   }
   row.append(info,actions);return row;
  }));
 }
 function renderMembers(){
  if(!memberReady){memberList.replaceChildren(el('p',memberError?'Не удалось загрузить участниц.':'Загрузка участниц…','club-admin-muted'));return}
  if(!catalog().ready){memberList.replaceChildren(el('p','Сверяю участниц с общей базой клиентов…','club-admin-muted'));return}
  const q=$('clubMemberSearch').value.trim().toLowerCase();
  const shown=members.filter(m=>invited(m)&&!m.replacedBy).map(m=>({m,p:m.clientId&&getProfile(m.clientId)})).filter(({m,p})=>!q||((p?profileName(p)+' '+p.phone:fullName(m))+' '+m.login).toLowerCase().includes(q)).sort((a,b)=>(a.p?profileName(a.p):fullName(a.m)).localeCompare(b.p?profileName(b.p):fullName(b.m),'ru'));
  if(!shown.length){memberList.replaceChildren(el('p','Участниц нет.','club-admin-muted'));return}
  const list=el('div',null,'client-list');
  for(const {m,p} of shown){
   const display=p?profileName(p):fullName(m),row=button(null,()=>p?api.open(p.id,'members'):void linkLegacy(m));
   const who=el('span',null,'client-list-identity'),title=el('strong',null,'client-name-with-crown');title.append(document.createTextNode(display));if(active(m))title.append(clubCrown());
   who.append(title,el('small',p?p.phone:'Связать с общей карточкой'));
   const end=el('span',null,'client-list-revenue');end.append(el('strong',memberStatus(m)),el('small',m.login));row.append(el('span',display.slice(0,1).toUpperCase(),'client-avatar'),who,end,el('span','›','client-list-arrow'));list.append(row);
  }
  memberList.replaceChildren(list);
 }
 async function moderate(a){if(!allowed()||busy||!confirm('Отклонить заявку '+a.name+'?'))return;
  try{await runTransaction(db,async tx=>{const s=await tx.get(appRef(a.id));if(!s.exists()||s.data().status!=='new')throw Error('Заявка уже изменена.');tx.update(appRef(a.id),{status:'rejected',reviewedAt:serverTimestamp()})});status('Заявка отклонена.')}
  catch(e){status(e.message||'Не удалось изменить заявку.',true)}
 }
 function selectedApp(id){const wanted=preferred.get(id);return applications.find(a=>a.clientId===id&&a.status==='new'&&a.id===wanted)||applications.find(a=>a.clientId===id&&a.status==='new')||null}
 function card(profile){
  if(!draft||draft.id!==profile.id){draft={id:profile.id,profile,node:el('section',null,'box client-box club-card-panel'),login:'',password:'',dirty:false,busy:false,message:'',secretState:'idle',loadedUid:null,loadedVersion:0};drawCard(draft);loadPassword(draft)}
  else draft.profile=profile;
  return draft.node;
 }
 function drawCard(d){
  if(d!==draft)return;
  const m=byClient(d.id),root=d.node;
  root.replaceChildren(el('h3','Женский клуб'),el('p',memberStatus(m)+' · Дата вступления: '+dateText(m?.invitedAt??(m&&!('clientId' in m)?m.createdAt:null)),'client-sub'));
  if(!memberReady){root.append(el('p',memberError?'Не удалось сверить аккаунты с сервером.':'Загружаю данные клуба…','msg'));return}
  const edit=d.edit,login=input(edit?.login??m?.login??d.login),password=input(edit?.password??d.password);
  login.maxLength=32;login.placeholder='Латиница, цифры, . _ -';login.disabled=d.busy||!!m&&!edit;login.oninput=()=>{if(edit)edit.login=login.value;else d.login=login.value;d.dirty=true};
  password.inputMode='numeric';password.maxLength=edit?128:m?128:7;password.placeholder=m?'Пароль':'Нажмите кнопку генерации';password.readOnly=!edit&&(!m||d.secretState!=='missing');password.disabled=d.busy;
  if(edit||m&&d.secretState==='missing'){password.inputMode=edit?'numeric':'text';password.placeholder=edit?'Введите пароль или сгенерируйте':'Ранее назначенный пароль';password.oninput=()=>{if(edit)edit.password=password.value;else d.password=password.value;d.dirty=true}}
  const pw=el('div',null,'club-password-row');pw.append(password);
  if(!m||edit){const gen=button('⟳',()=>{const value=randomClubPassword();if(edit)edit.password=value;else d.password=value;password.value=value;d.dirty=true});gen.className='club-password-generate';gen.setAttribute('aria-label','Сгенерировать пароль из семи цифр');gen.title='Сгенерировать пароль из 7 цифр';gen.disabled=d.busy;pw.append(gen)}
  const form=el('div',null,'club-card-fields');form.append(field('Логин',login),field('Пароль',pw));root.append(form);
  if(m&&d.secretState==='error'){root.append(button('Повторить загрузку',()=>{d.loadedUid=null;d.secretState='idle';loadPassword(d)}));}
  if(m&&d.secretState==='missing')root.append(el('p','Старый аккаунт: пароль ранее не сохранялся. Введите его для проверки и защищённого хранения.','client-sub'));
  const actions=el('div',null,'actions');
  if(edit){
   const save=button('Сохранить',()=>void saveEditedCredentials(d,m),'');save.disabled=d.busy;actions.append(save);
   const cancel=button('Отмена',()=>{d.edit=null;d.dirty=false;d.message='';drawCard(d)});cancel.disabled=d.busy;actions.append(cancel);
  }else{
   if(!m||d.secretState==='missing'){const save=button('Сохранить',()=>void (m?saveLegacyPassword(d,m):saveAccount(d)),'' );save.disabled=d.busy;actions.append(save)}
   if(m){
    const editButton=button('Редактировать',()=>{d.edit={login:m.login,password:d.password};d.dirty=true;d.message='После сохранения прежние данные для входа перестанут действовать.';drawCard(d)});editButton.disabled=d.busy||d.secretState!=='ready';actions.append(editButton);
    const create=button('Создать приглашение',()=>void createInvitation(d,m),'');create.disabled=d.busy||d.secretState!=='ready';actions.append(create);
    if(invited(m)){const access=button(m.active?'Заблокировать':'Восстановить доступ',()=>void changeAccess(d,m),m.active?'danger':'ghost');access.disabled=d.busy;actions.append(access)}
   }
  }
  root.append(actions,el('p',d.message,'msg'));
 }
 async function saveAccount(d){
  if(!allowed()||d.busy||busy||byClient(d.id))return;
  const login=normalizeLogin(d.login),password=d.password;
  if(!validLogin(login)||!validClubPassword(password)){d.message='Введите логин (латиница, 3–32 символа) и сгенерируйте 7 цифр.';drawCard(d);return}
  const token=epoch,app=selectedApp(d.id);
  d.busy=busy=true;d.message='Создаю аккаунт…';drawCard(d);
  let created=null,committed=false,record=null;
  try{
   const key=await ensureVault();
   const profile=await getDocFromServer(clientRef(d.id));if(!profile.exists())throw Error('Карточка клиента не найдена.');
   const existing=await getDocFromServer(linkRef(d.id));if(existing.exists())throw Error('У этой клиентки уже есть аккаунт клуба.');
   await provisioningReady;await signOut(provisionAuth);
   if(!allowed()||token!==epoch)throw Error('Сеанс изменился.');
   created=(await createUserWithEmailAndPassword(provisionAuth,loginEmail(login),password)).user;
   const sealed=await sealClubSecret(key,password,secretContext(d.id,created.uid));
   record={...nameProjection(profile.data()),login,active:false,applicationId:app?.id||'',clientId:d.id,invitedAt:null,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
   await runTransaction(db,async tx=>{
    const [p,l,m]=await Promise.all([tx.get(clientRef(d.id)),tx.get(linkRef(d.id)),tx.get(memberRef(created.uid))]);
    const a=app?await tx.get(appRef(app.id)):null;
    if(!p.exists()||l.exists()||m.exists()||(a&&(!a.exists()||a.data().status!=='new'||a.data().clientId!==d.id)))throw Error('Карточка или заявка изменилась. Обновите данные.');
    tx.set(linkRef(d.id),{memberUid:created.uid,createdAt:serverTimestamp()});
    tx.set(memberRef(created.uid),{...record,...nameProjection(p.data())});
    tx.set(secretRef(d.id),{memberUid:created.uid,...sealed,version:2,createdAt:serverTimestamp()});
   });committed=true;
  }catch(e){
   if(created&&!committed){try{const probe=await getDocFromServer(memberRef(created.uid));if(probe.exists())committed=true;else if(allowed()&&token===epoch)await deleteUser(created)}catch{}}
   if(!committed)d.message=e.code==='auth/email-already-in-use'?'Этот логин уже занят. Выберите другой.':e.message||'Не удалось сохранить аккаунт.';
  }finally{try{await signOut(provisionAuth)}catch{};busy=false;d.busy=false}
  if(token!==epoch||d!==draft)return;
  if(committed){d.dirty=false;d.login=login;d.password=password;d.secretState='ready';d.loadedUid=created.uid;d.loadedVersion=vaultVersion;d.message='Аккаунт сохранён. Для открытия доступа создайте приглашение.';updateLocal({...record,id:created.uid,createdAt:null,updatedAt:null})}
  drawCard(d);
 }
 async function saveLegacyPassword(d,m){
  if(!allowed()||d.busy||busy||!d.password)return;
  d.busy=busy=true;d.message='Проверяю пароль…';drawCard(d);const token=epoch,password=d.password;
  try{const key=await ensureVault();await provisioningReady;await signOut(provisionAuth);const {user}=await signInWithEmailAndPassword(provisionAuth,loginEmail(m.login),password);if(user.uid!==m.id)throw Error('Пароль не соответствует аккаунту.');
   const sealed=await sealClubSecret(key,password,secretContext(d.id,m.id));
   await runTransaction(db,async tx=>{const existing=await tx.get(secretRef(d.id));if(existing.exists()){if(existing.data().version!==1||existing.data().memberUid!==m.id)throw Error('Пароль уже был сохранён. Откройте карточку заново.');tx.update(secretRef(d.id),{...sealed,version:2})}else tx.set(secretRef(d.id),{memberUid:m.id,...sealed,version:2,createdAt:serverTimestamp()})});
   d.dirty=false;d.secretState='ready';d.loadedUid=m.id;d.loadedVersion=vaultVersion;d.message='Пароль сохранён в защищённом хранилище.';
  }catch(e){d.message=e.code?.startsWith('auth/')?'Не удалось проверить ранее назначенный пароль.':e.message||'Не удалось сохранить пароль.'}
  finally{try{await signOut(provisionAuth)}catch{};busy=d.busy=false;if(token===epoch&&draft===d)drawCard(d)}
 }
 // A login change provisions a fresh Firebase identity (email enumeration
 // protection forbids changing a synthetic, non-deliverable email in place).
 // A single transaction transfers the common client link and revokes the old UID.
 async function saveEditedCredentials(d,m){
  if(!allowed()||d.busy||busy||!d.edit||!m||d.secretState!=='ready')return;
  const login=normalizeLogin(d.edit.login),password=d.edit.password,oldPassword=d.password;
  if(!validLogin(login)||(password!==oldPassword&&!validClubPassword(password))){d.message='Логин: 3–32 символа латиницей. Новый пароль: ровно 7 цифр.';drawCard(d);return}
  if(login===m.login&&password===oldPassword){d.edit=null;d.dirty=false;d.message='Данные не изменились.';drawCard(d);return}
  d.busy=busy=true;d.message='Сохраняю новые данные…';drawCard(d);
  const token=epoch,rotate=login!==m.login;let replacement=null,changedAuth=false,attemptedPasswordUpdate=false,committed=false,oldUser=null,key=null,original=null,updated=null,retired=null,warning='';
  try{
   key=await ensureVault();
   const [current,link,credential]=await Promise.all([getDocFromServer(memberRef(m.id)),getDocFromServer(linkRef(d.id)),getDocFromServer(secretRef(d.id))]);
   if(!current.exists()||current.data().replacedBy||current.data().login!==m.login||!link.exists()||link.data().memberUid!==m.id||!credential.exists()||credential.data().version!==2||credential.data().memberUid!==m.id)throw Error('Данные изменились. Откройте карточку заново.');
   original=credential.data();
   if(await openClubSecret(key,original,secretContext(d.id,m.id))!==oldPassword)throw Error('Пароль изменился. Откройте карточку заново.');
   await provisioningReady;await signOut(provisionAuth);
   oldUser=(await signInWithEmailAndPassword(provisionAuth,loginEmail(m.login),oldPassword)).user;
   if(oldUser.uid!==m.id)throw Error('Не удалось подтвердить действующий аккаунт.');
   if(!allowed()||token!==epoch)throw Error('Сеанс изменился.');
   if(rotate){
    await signOut(provisionAuth);replacement=(await createUserWithEmailAndPassword(provisionAuth,loginEmail(login),password)).user;
    const sealed=await sealClubSecret(key,password,secretContext(d.id,replacement.uid));
    await runTransaction(db,async tx=>{
     const [o,l,c,n]=await Promise.all([tx.get(memberRef(m.id)),tx.get(linkRef(d.id)),tx.get(secretRef(d.id)),tx.get(memberRef(replacement.uid))]);
     if(!o.exists()||o.data().replacedBy||o.data().login!==m.login||!l.exists()||l.data().memberUid!==m.id||!c.exists()||c.data().cipher!==original.cipher||c.data().iv!==original.iv||n.exists())throw Error('Данные изменились. Откройте карточку заново.');
     const old=o.data(),a=old.applicationId?await tx.get(appRef(old.applicationId)):null;
     if(a?.exists()&&a.data().status==='approved'&&a.data().memberUid!==m.id)throw Error('Заявка уже связана с другим аккаунтом.');
     const {replacedBy,...copy}=old;
     updated={...copy,login,updatedAt:serverTimestamp()};retired={...old,active:false,replacedBy:replacement.uid,updatedAt:serverTimestamp()};
     tx.set(memberRef(replacement.uid),updated);
     tx.update(memberRef(m.id),{active:false,replacedBy:replacement.uid,updatedAt:serverTimestamp()});
     tx.update(linkRef(d.id),{memberUid:replacement.uid});
     tx.update(secretRef(d.id),{memberUid:replacement.uid,...sealed,version:2});
     if(a?.exists()&&a.data().status==='approved')tx.update(appRef(old.applicationId),{memberUid:replacement.uid});
    });committed=true;
   }else{
    const sealed=await sealClubSecret(key,password,secretContext(d.id,m.id));
    attemptedPasswordUpdate=true;await updatePassword(oldUser,password);changedAuth=true;
    await runTransaction(db,async tx=>{
     const [l,c]=await Promise.all([tx.get(linkRef(d.id)),tx.get(secretRef(d.id))]);
     if(!l.exists()||l.data().memberUid!==m.id||!c.exists()||c.data().cipher!==original.cipher||c.data().iv!==original.iv)throw Error('Данные изменились. Откройте карточку заново.');
     tx.update(secretRef(d.id),{...sealed,version:2});
    });committed=true;
   }
  }catch(e){
   if(rotate&&replacement&&!committed){
    try{const l=await getDocFromServer(linkRef(d.id));if(l.exists()&&l.data().memberUid===replacement.uid)committed=true;else if(allowed()&&token===epoch)await deleteUser(replacement)}catch{}
   }else if(attemptedPasswordUpdate&&!committed){
    try{const c=await getDocFromServer(secretRef(d.id));if(c.exists()&&c.data().memberUid===m.id){
     const stored=await openClubSecret(key,c.data(),secretContext(d.id,m.id));
     if(stored===password)committed=true;else if(changedAuth)await updatePassword(oldUser,stored);else{await signOut(provisionAuth);try{const changed=(await signInWithEmailAndPassword(provisionAuth,loginEmail(m.login),password)).user;if(changed.uid!==m.id)throw Error('Аккаунт изменился.');await updatePassword(changed,stored)}catch(err){if(err.code!=='auth/invalid-credential'&&err.code!=='auth/wrong-password')throw err}}
    }}catch{warning=' Не удалось подтвердить итог изменения пароля. Не отправляйте приглашение до повторной проверки.'}
   }
   if(!committed)d.message=(e.code==='auth/email-already-in-use'?'Этот логин уже занят. Выберите другой.':e.message||'Не удалось изменить данные.')+warning;
  }
  if(committed&&rotate){
   // The old identity is already disabled by Firestore. Delete only the
   // superseded Auth record after verifying the new link was committed.
   try{await signOut(provisionAuth);const obsolete=(await signInWithEmailAndPassword(provisionAuth,loginEmail(m.login),oldPassword)).user;if(obsolete.uid===m.id)await deleteUser(obsolete)}catch{/* The old UID still has no club access. */}
  }
  try{await signOut(provisionAuth)}catch{};busy=d.busy=false;
  if(token!==epoch||draft!==d)return;
  if(committed){
   if(rotate){
    const newId=replacement.uid;
    members=members.filter(x=>x.id!==m.id&&x.id!==newId).concat({id:m.id,...(retired||m),active:false,replacedBy:newId},{...(updated||m),id:newId,login});
    d.loadedUid=newId;
   }else d.loadedUid=m.id;
   d.edit=null;d.dirty=false;d.login=login;d.password=password;d.secretState='ready';d.loadedVersion=vaultVersion;d.message='Данные изменены. Можно создать новое приглашение.';renderMembers();renderApplications();api?.changed?.();
  }
  drawCard(d);
 }
 async function createInvitation(d,m){
  if(!allowed()||d.busy||busy||!vaultKey||d.secretState!=='ready')return;
  d.busy=busy=true;d.message='Формирую приглашение…';drawCard(d);
  const token=epoch;let blobs;
  try{
   blobs=await buildClubInvitation(m.login,d.password);
   if(token!==epoch||!allowed())throw Error('Сеанс изменился.');
   if(!invited(m)){
    await runTransaction(db,async tx=>{
     const s=await tx.get(memberRef(m.id));if(!s.exists()||s.data().clientId!==d.id)throw Error('Аккаунт изменился.');
     const v=s.data();if(v.invitedAt!=null)return;
     const app=v.applicationId?await tx.get(appRef(v.applicationId)):null;
     if(app&&(!app.exists()||app.data().status!=='new'||app.data().clientId!==d.id))throw Error('Заявка уже изменена.');
     tx.update(memberRef(m.id),{active:true,invitedAt:serverTimestamp(),updatedAt:serverTimestamp()});
     if(app)tx.update(appRef(v.applicationId),{status:'approved',memberUid:m.id,reviewedAt:serverTimestamp()});
    });
    const persisted=await getDocFromServer(memberRef(m.id));if(persisted.exists())updateLocal({id:m.id,...persisted.data()});
   }
   if(token!==epoch||draft!==d)return;
   invitationDialog=showClubInvitation(blobs,m.login);d.message='Приглашение создано.'+(m.active===false&&invited(m)?' Доступ остаётся заблокированным.':'');
  }catch(e){d.message=e.message||'Не удалось создать приглашение.'}
  finally{busy=d.busy=false;if(token===epoch&&draft===d)drawCard(d)}
 }
 async function changeAccess(d,m){if(!allowed()||d.busy||busy||!invited(m)||!confirm((m.active?'Закрыть':'Открыть')+' доступ в клуб?'))return;
  d.busy=busy=true;drawCard(d);
  try{await runTransaction(db,async tx=>{const s=await tx.get(memberRef(m.id));if(!s.exists()||s.data().active!==m.active||!invited(s.data()))throw Error('Статус изменился.');tx.update(memberRef(m.id),{active:!m.active,updatedAt:serverTimestamp()})});updateLocal({...m,active:!m.active});d.message=m.active?'Доступ заблокирован.':'Доступ восстановлен.'}
  catch(e){d.message=e.message||'Не удалось изменить доступ.'}finally{busy=d.busy=false;if(draft===d)drawCard(d)}
 }
 async function saveProfile(id,data){
  if(!allowed())throw Error('Войдите в админку.');
  await runTransaction(db,async tx=>{
   const [p,l]=await Promise.all([tx.get(clientRef(id)),tx.get(linkRef(id))]);
   if(!p.exists())throw Error('Карточка клиента не найдена.');
   let m=null;if(l.exists()){const ref=memberRef(l.data().memberUid),s=await tx.get(ref);if(!s.exists()||s.data().clientId!==id)throw Error('Связь клуба требует проверки.');m=ref}
   tx.update(clientRef(id),{...data,updatedAt:serverTimestamp()});if(m)tx.update(m,{...nameProjection(data),updatedAt:serverTimestamp()});
  });
 }
 $('clubAppFilter').addEventListener('change',renderApplications);$('clubMemberSearch').addEventListener('input',renderMembers);
 add.addEventListener('click',async()=>{if(!allowed()||busy||!api)return;const id=await api.pick({name:'',phone:''});if(id)api.open(id,'members')});
 function start(){
  if(!allowed()||stopA||stopM)return;
  const token=++epoch;appReady=memberReady=appError=memberError=false;renderApplications();renderMembers();
  stopA=onSnapshot(collection(db,'clubApplications'),{includeMetadataChanges:true},s=>{if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;applications=s.docs.map(d=>({id:d.id,...d.data()}));appReady=true;setBadge(applications.filter(x=>x.status==='new').length);renderApplications();},()=>{if(token===epoch){appReady=false;appError=true;renderApplications()}});
  stopM=onSnapshot(collection(db,'clubMembers'),{includeMetadataChanges:true},s=>{if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;members=s.docs.map(d=>({id:d.id,...d.data()}));memberReady=true;notify()},()=>{if(token===epoch){memberReady=false;memberError=true;notify()}});
 }
 function clear(){epoch++;stopA?.();stopM?.();stopA=stopM=null;applications=[];members=[];preferred.clear();appReady=memberReady=appError=memberError=false;setBadge(0);if(invitationDialog?.open)invitationDialog.close();invitationDialog=null;draft=null;vaultKey=null;vaultPromise=null;legacyKey=null;vaultVersion++;appList.replaceChildren();memberList.replaceChildren();status('');}
 return{start,clear,requestLeave,setClientApi,onClients,card,active:id=>memberReady&&active(byClient(id)),saveProfile,unlockFromLogin};
}
