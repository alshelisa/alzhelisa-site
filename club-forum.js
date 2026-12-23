import {collection,doc,query,where,onSnapshot,addDoc,updateDoc,deleteDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const cats=[['intro','Знакомство','✿'],['care','Забота о себе','❧'],['inspiration','Вдохновение','☀']];
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls='club-forum-link')=>{const n=el('button',text,cls);n.type='button';n.addEventListener('click',fn);return n};
const time=t=>typeof t==='number'?t:t?.toMillis?.()??(t?.seconds??0)*1000;
const date=t=>{try{return new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'}).format(typeof t==='number'?new Date(t):t.toDate())}catch{return '—'}};
const countText=n=>n+' '+(n%100>=11&&n%100<=14?'ответов':n%10===1?'ответ':n%10>=2&&n%10<=4?'ответа':'ответов');
const excerpt=(s,n=155)=>s.length>n?s.slice(0,n).replace(/\s+\S*$/,'')+'…':s;
const seedIds=['forum-quiet','forum-inspiration','forum-rituals','forum-welcome'];
const catName=id=>cats.find(c=>c[0]===id)?.[1]||'Общее';
const snapOK=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
export function mountClubForum({db,root}){
 const $=id=>root.querySelector('#'+id),list=$('clubForumList'),detail=$('clubForumDetail'),topicsNode=$('clubForumTopics'),filters=$('clubForumCategories'),newBtn=$('clubForumNew'),form=$('clubForumForm'),dialog=$('clubForumDialog'),replyForm=$('clubForumReplyForm'),status=$('clubForumStatus'),replyStatus=$('clubForumReplyStatus');
 const topicsRef=collection(db,'clubForumTopics'),topicRef=id=>doc(db,'clubForumTopics',id),repliesRef=id=>collection(db,'clubForumTopics',id,'replies');
 let identity=null,active=false,epoch=0,repairing=false,stops=new Map(),stopTopics=null,topics=[],replies=new Map(),filter='',opened='',ready=false,busy=false,replyBusy=false,editing='';
 const own=t=>identity?.key===t.authorId,admin=()=>identity?.admin===true,canManage=t=>own(t)||admin();
 function setIdentity(data,uid){
  const key=data?.clientId||uid;if(!key)return;
  if(identity&&identity.key!==key)clear();
  identity={key,name:String(data.firstName||'').trim(),admin:data.role==='admin'};
  if(active){render();void repairSeedDates()}
 }
 function setVisible(value){
  if(!value){stop();return}if(active||!identity)return;
  active=true;const token=++epoch;ready=false;status.textContent='Загружаем форум…';render();
  stopTopics=onSnapshot(query(topicsRef,where('hidden','==',false)),{includeMetadataChanges:true},s=>{
   if(token!==epoch||!active||!snapOK(s))return;
   topics=s.docs.map(d=>({id:d.id,...d.data()}));ready=true;status.textContent='';
   const ids=new Set(topics.map(t=>t.id));for(const [id,unsub] of stops)if(!ids.has(id)){unsub();stops.delete(id);replies.delete(id)}
   if(opened&&!ids.has(opened))back();
   for(const topic of topics)if(!stops.has(topic.id)){
    const id=topic.id;stops.set(id,onSnapshot(repliesRef(id),{includeMetadataChanges:true},rs=>{
     if(token!==epoch||!active||!snapOK(rs)||!topics.some(t=>t.id===id))return;
     replies.set(id,rs.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>time(a.createdAt)-time(b.createdAt)||a.id.localeCompare(b.id)));render();
    },()=>{if(token===epoch){replies.delete(id);render()}}));
   }
   render();void repairSeedDates();
  },()=>{if(token!==epoch)return;ready=false;topics=[];for(const unsub of stops.values())unsub();stops.clear();replies.clear();opened='';status.textContent='Не удалось загрузить форум. Откройте раздел заново.';render()});
 }
 // Correct only the initial imported topics with numeric timestamps. The server
 // permits an administrator to replace the date with a server timestamp once,
 // without changing any other field or permitting numeric dates on new writes.
 async function repairSeedDates(){
  if(!admin()||!active||repairing)return;
  const pending=seedIds.filter(id=>topics.some(t=>t.id===id&&typeof t.createdAt==='number'));if(!pending.length)return;
  const token=epoch;repairing=true;
  try{for(const id of pending){if(token!==epoch||!active||!admin())break;await updateDoc(topicRef(id),{createdAt:serverTimestamp()})}}
  catch{ /* Forum is still readable; the owner can retry on next visit. */ }
  finally{if(token===epoch)repairing=false;}
 }
 function stop(){
  if(!active&&!stopTopics)return;
  active=false;epoch++;stopTopics?.();stopTopics=null;for(const f of stops.values())f();stops.clear();topics=[];replies.clear();ready=false;opened='';filter='';busy=replyBusy=repairing=false;editing='';$('clubForumSave').disabled=false;form.reset();replyForm.reset();if(dialog.open)dialog.close();status.textContent=replyStatus.textContent='';topicsNode.replaceChildren();filters.replaceChildren();$('clubForumTopicBody').replaceChildren();$('clubForumReplies').replaceChildren();$('clubForumTopicTitle').textContent='';list.hidden=false;detail.hidden=true;newBtn.disabled=true;
 }
 function clear(){stop();identity=null}
 function back(){opened='';replyForm.reset();replyStatus.textContent='';render()}
 function topicOpen(t){opened=t.id;replyForm.reset();replyStatus.textContent='';render();window.scrollTo(0,0)}
 function recent(t){const rs=replies.get(t.id);return rs?.at(-1)?.createdAt||t.createdAt}
 function render(){
  if(!active||!identity)return;
  newBtn.disabled=!ready||busy;list.hidden=!!opened;detail.hidden=!opened;
  if(opened){const topic=topics.find(t=>t.id===opened);if(topic)renderDetail(topic);return}
  filters.replaceChildren();for(const [id,name] of [['','Все темы'],...cats]){
   const b=btn(name,()=>{filter=id;render()},'club-video-filter');b.setAttribute('aria-pressed',String(id===filter));filters.append(b);
  }
  topicsNode.replaceChildren();if(!ready)return;
  const shown=topics.filter(t=>!filter||t.categoryId===filter).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||time(recent(b))-time(recent(a))||a.id.localeCompare(b.id));
  if(!shown.length){topicsNode.append(el('p','Пока нет тем. Начните обсуждение.','club-forum-empty'));return}
  for(const t of shown){
   const row=el('article',null,'club-forum-row'),icon=el('div',cats.find(c=>c[0]===t.categoryId)?.[2]||'✧','club-forum-icon');icon.setAttribute('aria-hidden','true');
   const body=el('div',null,'club-forum-row-body');if(t.pinned)body.append(el('span','♢ Закреплено','club-forum-pin'));
   const heading=el('h3');heading.append(btn(t.title,()=>topicOpen(t),'club-forum-title'));body.append(heading,el('p',excerpt(t.text),'club-forum-excerpt'),el('p',catName(t.categoryId)+' · Автор: '+t.authorName,'club-forum-meta'));
   const rs=replies.get(t.id),info=el('div',null,'club-forum-info'),last=rs?.at(-1);
   info.append(el('span',rs?'♧ '+countText(rs.length):'…','club-forum-count'),el('span',last?'Последний ответ: '+date(last.createdAt):rs?'Нет ответов':'Загрузка…','club-forum-last'));
   row.append(icon,body,info);topicsNode.append(row);
  }
 }
 function renderDetail(t){
  $('clubForumTopicTitle').textContent=t.title;const body=$('clubForumTopicBody');body.replaceChildren();
  body.append(el('p',catName(t.categoryId)+' · '+t.authorName+' · '+date(t.createdAt),'club-forum-meta'),el('p',t.text,'club-forum-text'));
  const actions=el('div',null,'club-forum-tools');
  if(admin())actions.append(btn(t.pinned?'Открепить':'Закрепить',()=>void change(t,{pinned:!t.pinned})));
  if(canManage(t)){actions.append(btn('Редактировать',()=>openForm(t)),btn('Удалить тему',()=>{if(confirm('Удалить тему и скрыть все её ответы?'))void change(t,{hidden:true})},'club-forum-link danger'))}
  body.append(actions);const out=$('clubForumReplies'),rs=replies.get(t.id);out.replaceChildren();
  if(!rs){out.append(el('p','Загружаем ответы…','club-forum-empty'))}else if(!rs.length){out.append(el('p','Ответов пока нет. Начните обсуждение.','club-forum-empty'))}else for(const r of rs){
   const row=el('article',null,'club-forum-reply'),avatar=el('div',(r.authorName||'?').slice(0,1).toUpperCase(),'club-forum-icon'),message=el('div');
   message.append(el('p',r.authorName+' · '+date(r.createdAt),'club-forum-meta'),el('p',r.text,'club-forum-text'));
   if(canManage(r))message.append(btn('Удалить',()=>{if(confirm('Удалить ответ?'))void removeReply(t,r)},'club-forum-link danger'));
   row.append(avatar,message);out.append(row);
  }
  $('clubForumReplySend').disabled=replyBusy||!rs;
 }
 async function change(t,fields){if(!active||!canManage(t)||('pinned' in fields&&!admin()))return;try{await updateDoc(topicRef(t.id),fields)}catch{replyStatus.textContent='Не удалось сохранить изменения.'}}
 async function removeReply(t,r){if(!active||!canManage(r))return;try{await deleteDoc(doc(db,'clubForumTopics',t.id,'replies',r.id))}catch{replyStatus.textContent='Не удалось удалить ответ.'}}
 function openForm(t=null){if(!active||!ready||busy||(t&&!canManage(t)))return;editing=t?.id||'';form.reset();$('clubForumFormTitle').textContent=t?'Редактировать тему':'Новая тема';form.elements.title.value=t?.title||'';form.elements.text.value=t?.text||'';form.elements.category.value=t?.categoryId||filter||'intro';$('clubForumFormStatus').textContent='';dialog.showModal();form.elements.title.focus()}
 newBtn.addEventListener('click',()=>openForm());$('clubForumBack').addEventListener('click',()=>{back();window.scrollTo(0,0)});
 $('clubForumClose').addEventListener('click',()=>{if(!busy)dialog.close()});dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!active||!ready||busy||!identity)return;
  const title=form.elements.title.value.trim(),text=form.elements.text.value.trim(),categoryId=form.elements.category.value,formStatus=$('clubForumFormStatus');
  if(!title||title.length>150||!text||text.length>5000||!cats.some(c=>c[0]===categoryId)){formStatus.textContent='Заполните название, категорию и текст.';return}
  const token=epoch;busy=true;$('clubForumSave').disabled=true;
  try{
   if(editing){const t=topics.find(x=>x.id===editing);if(!t||!canManage(t))throw Error('Тема недоступна.');await updateDoc(topicRef(editing),{title,text,categoryId})}
   else {await addDoc(topicsRef,{title,text,categoryId,authorId:identity.key,authorName:identity.name,pinned:false,hidden:false,createdAt:serverTimestamp()});filter=''}
   if(token===epoch&&active){dialog.close();form.reset();render()}
  }catch{if(token===epoch)formStatus.textContent='Не удалось сохранить тему. Попробуйте ещё раз.'}
  finally{if(token===epoch){busy=false;$('clubForumSave').disabled=false;render()}}
 });
 replyForm.addEventListener('submit',async e=>{
  e.preventDefault();const text=replyForm.elements.text.value.trim(),id=opened;if(!active||!identity||!id||replyBusy||!text||text.length>3000||!replies.has(id))return;
  const token=epoch;replyBusy=true;$('clubForumReplySend').disabled=true;replyStatus.textContent='';
  try{await addDoc(repliesRef(id),{authorId:identity.key,authorName:identity.name,text,createdAt:serverTimestamp()});if(token===epoch&&opened===id)replyForm.reset()}
  catch{if(token===epoch&&opened===id)replyStatus.textContent='Не удалось отправить ответ.'}
  finally{if(token===epoch){replyBusy=false;render()}}
 });
 return {setIdentity,setVisible,clear};
}
