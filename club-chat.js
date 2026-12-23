import {collection,doc,query,orderBy,limit,onSnapshot,addDoc,setDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,fn,cls)=>{const n=el('button',text,cls);n.type='button';n.addEventListener('click',fn);return n};
const time=m=>{try{return new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'}).format(m.createdAt.toDate())}catch{return ''}};
const day=m=>{try{return new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).format(m.createdAt.toDate())}catch{return ''}};
const safePhoto=s=>typeof s==='string'&&s.length>0&&s.length<=190000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s);
const photoSrc=s=>safePhoto(s)?'data:image/jpeg;base64,'+s:'';
const preview=m=>m?.text?.trim()||'Фотография';
const excerpt=m=>preview(m).slice(0,140)+(preview(m).length>140?'…':'');
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
async function compressPhoto(file,avatar=false){
 if(!file||!/^image\/(jpeg|png|webp|gif|bmp)$/i.test(file.type))throw Error('Выберите изображение JPG, PNG или WebP.');
 if(file.size>20*1024*1024)throw Error('Выберите фотографию не больше 20 МБ.');
 const url=URL.createObjectURL(file);let img;
 try{img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Не удалось открыть изображение.'));i.src=url})}
 finally{URL.revokeObjectURL(url)}
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const max=avatar?180:1100,target=avatar?28000:185000;
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
 if(!iw||!ih)throw Error('Не удалось открыть изображение.');
 for(let scale=1;scale>=.25;scale*=.72){
  const ratio=Math.min(1,max*scale/Math.max(iw,ih));const size=Math.round(max*scale);
  canvas.width=avatar?size:Math.max(1,Math.round(iw*ratio));canvas.height=avatar?size:Math.max(1,Math.round(ih*ratio));
  ctx.fillStyle='#271408';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(avatar){const side=Math.min(iw,ih);ctx.drawImage(img,(iw-side)/2,(ih-side)/2,side,side,0,0,size,size)}
  else ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const quality of [.85,.7,.55,.4]){const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(data&&data.length<=target)return data;}
 }
 throw Error('Не удалось уменьшить фотографию. Выберите другое изображение.');
}
export function mountClubChat({db,root}){
 const $=id=>root.querySelector('#'+id),panel=$('clubChatPanel'),feed=$('clubChatFeed'),messagesNode=$('clubChatMessages'),more=$('clubChatMore'),pin=$('clubChatPin'),pinText=$('clubChatPinText'),unpin=$('clubChatUnpin'),form=$('clubChatForm'),text=$('clubChatText'),send=$('clubChatSend'),status=$('clubChatStatus'),file=$('clubChatPhoto'),attachment=$('clubChatAttachment'),attachmentImage=$('clubChatAttachmentImage'),reply=$('clubChatReply'),replyText=$('clubChatReplyText'),emoji=$('clubChatEmojiPanel'),avatarInput=$('clubAvatarInput'),avatarPreview=$('clubAvatarPreview'),avatarRemove=$('clubAvatarRemove'),avatarMessage=$('clubAvatarMessage'),lightbox=$('clubChatPhotoDialog'),lightboxImg=$('clubChatFullPhoto');
 const msgRef=id=>doc(db,'clubChatMessages',id),pinRef=()=>doc(db,'clubChatSettings','pin'),avatarRef=id=>doc(db,'clubChatAvatars',id);
 let identity=null,mode='',epoch=0,watchSeq=0,chatSession=0,stopMessages=null,stopPin=null,stopPinnedMessage=null,stopAvatars=null,avatars={},messages=[],pinned=null,pinnedId='',ready=false,historyLimit=60,sendBusy=false,photoBusy=false,avatarBusy=false,photo='',replyId='',firstRender=true,loadingMore=false,oldHeight=0,oldTop=0,autoScroll=false,photoToken=0;
 const active=()=>!!identity&&mode==='chat',admin=()=>!!identity?.admin,own=m=>m.authorId===identity?.key;
 const notify=v=>{status.textContent=v||''};
 const stop=(f)=>{f?.();return null};
 const snapshots=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
 function avatar(node,key,name){node.replaceChildren();const src=photoSrc(avatars[key]);if(src){const i=el('img');i.src=src;i.alt='';node.append(i)}else node.textContent=String(name||'?').trim().slice(0,1).toUpperCase()||'?';}
 function profile(){if(!identity)return;avatar(avatarPreview,identity.key,identity.name);avatarRemove.disabled=avatarBusy||!avatars[identity.key];avatarInput.disabled=avatarBusy;}
 function watchAvatars(){
  if(stopAvatars)return;const token=epoch;
  stopAvatars=onSnapshot(collection(db,'clubChatAvatars'),{includeMetadataChanges:true},s=>{
   if(token!==epoch||!identity||!snapshots(s))return;avatars=Object.fromEntries(s.docs.map(d=>[d.id,d.data().photo]));profile();if(active())render();
  },()=>{if(token===epoch){avatars={};profile();if(active())render()}});
 }
 function setIdentity(data,uid){
  const id=data?.clientId||uid;if(!validId(id))return;
  const changed=!identity||identity.key!==id;
  if(changed)clear();
  const previousAdmin=identity?.admin;identity={key:id,name:String(data.firstName||'').trim(),admin:data.role==='admin'};
  if(mode==='chat'||mode==='profile')watchAvatars();profile();if(active()&&(changed||previousAdmin!==identity.admin))render();
 }
 function updateControls(){send.disabled=!active()||!ready||sendBusy||photoBusy;file.disabled=!active()||sendBusy||photoBusy;}
 function setMode(next){
  if(mode===next)return;
  if(mode==='chat')stopChat();
  mode=next;
  if(!identity)return;
  if(next==='chat'||next==='profile')watchAvatars();
  if(next==='profile')profile();
  if(next==='chat'){chatSession++;historyLimit=60;ready=false;firstRender=true;notify('Загружаем переписку…');startMessages();watchPin();updateControls();}
 }
 function stopChat(){
  watchSeq++;chatSession++;stopMessages=stop(stopMessages);stopPin=stop(stopPin);stopPinnedMessage=stop(stopPinnedMessage);messages=[];pinned=null;pinnedId='';ready=false;loadingMore=false;firstRender=true;autoScroll=false;replyId='';photo='';photoBusy=false;photoToken++;sendBusy=false;
  text.value='';attachmentImage.removeAttribute('src');attachment.hidden=true;reply.hidden=true;pin.hidden=true;emoji.hidden=true;lightboxImg.removeAttribute('src');if(lightbox.open)lightbox.close();messagesNode.replaceChildren();more.hidden=true;notify('');updateControls();
 }
 function clear(){epoch++;stopChat();stopAvatars=stop(stopAvatars);avatars={};identity=null;mode='';avatarBusy=false;avatarPreview.replaceChildren();avatarInput.value='';avatarMessage.textContent='';}
 function startMessages(){
  stopMessages=stop(stopMessages);const token=epoch,seq=++watchSeq;
  stopMessages=onSnapshot(query(collection(db,'clubChatMessages'),orderBy('createdAt','desc'),limit(historyLimit)),{includeMetadataChanges:true},s=>{
   if(token!==epoch||seq!==watchSeq||!active()||!snapshots(s))return;
   messages=s.docs.map(d=>({id:d.id,...d.data()})).reverse();ready=true;more.hidden=s.docs.length<historyLimit;more.disabled=false;notify('');updateControls();render();
  },()=>{if(token===epoch&&seq===watchSeq&&active()){ready=false;messages=[];notify('Не удалось загрузить сообщения. Обновите страницу.');updateControls();render()}});
 }
 function watchPin(){
  const token=epoch;
  stopPin=onSnapshot(pinRef(),{includeMetadataChanges:true},s=>{
   if(token!==epoch||!active()||!snapshots(s))return;const id=s.exists()?s.data().messageId:'';
   if(id===pinnedId)return;pinnedId=id;pinned=null;stopPinnedMessage=stop(stopPinnedMessage);renderPin();
   if(!validId(id))return;
   stopPinnedMessage=onSnapshot(msgRef(id),{includeMetadataChanges:true},m=>{if(token!==epoch||!active()||id!==pinnedId||!snapshots(m))return;pinned=m.exists()?{id,...m.data()}:null;renderPin()},()=>{if(token===epoch&&id===pinnedId){pinned=null;renderPin()}});
  },()=>{if(token===epoch&&active()){pinned=null;renderPin()}});
 }
 function renderPin(){pin.hidden=!pinned||!active();unpin.hidden=!admin();if(pin.hidden){pinText.textContent='';return} $('clubChatPinAuthor').textContent='Закреплено · '+pinned.authorName;pinText.textContent=excerpt(pinned)}
 function scrollBottom(){requestAnimationFrame(()=>{if(active())feed.scrollTop=feed.scrollHeight})}
 function render(){
  if(!active())return;
  const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<80,previousTop=feed.scrollTop;
  messagesNode.replaceChildren();
  if(ready&&!messages.length)messagesNode.append(el('p','Здесь начинается ваше общение. Напишите первое сообщение.','club-chat-empty'));
  let lastDay='';
  for(const m of messages){
   const d=day(m);if(d&&d!==lastDay){messagesNode.append(el('div',d,'club-chat-day'));lastDay=d}
   const row=el('article',null,'club-chat-row'+(own(m)?' mine':''));row.dataset.messageId=m.id;
   const a=el('div',null,'club-chat-avatar');avatar(a,m.authorId,m.authorName);row.append(a);
   const body=el('div',null,'club-chat-message'),top=el('div',null,'club-chat-message-head');
   top.append(el('strong',own(m)?'Вы':m.authorName),el('time',time(m)));body.append(top);
   const bubble=el('div',null,'club-chat-bubble');
   if(m.replyId){const target=messages.find(x=>x.id===m.replyId)||(pinned?.id===m.replyId?pinned:null);const quote=el('div',null,'club-chat-quote');quote.append(el('strong',target?.authorName||'Ответ на сообщение'),el('span',target?excerpt(target):''));bubble.append(quote)}
   if(m.text)bubble.append(el('p',m.text,'club-chat-text'));
   const src=photoSrc(m.photo);if(src){const b=button('',()=>{lightboxImg.src=src;lightbox.showModal()},'club-chat-photo');b.setAttribute('aria-label','Открыть фотографию');const img=el('img');img.src=src;img.alt='Фото в сообщении';img.loading='lazy';b.append(img);bubble.append(b)}
   body.append(bubble);
   const tools=el('div',null,'club-chat-tools'),reactions=m.reactions||{},count=Object.values(reactions).filter(x=>x===true).length,liked=reactions[identity.key]===true;
   const heart=button((liked?'♥':'♡')+(count?' '+count:''),()=>void react(m),'club-chat-heart');heart.setAttribute('aria-label',liked?'Убрать реакцию':'Поставить реакцию');heart.setAttribute('aria-pressed',String(liked));tools.append(heart,button('Ответить',()=>beginReply(m),'club-chat-tool'));
   if(admin())tools.append(button(pinnedId===m.id?'Открепить':'Закрепить',()=>void pinMessage(pinnedId===m.id?'':m.id),'club-chat-tool'));
   if(admin()||own(m))tools.append(button('Удалить',()=>void remove(m),'club-chat-tool club-chat-delete'));
   body.append(tools);row.append(body);messagesNode.append(row);
  }
  renderPin();
  if(loadingMore){feed.scrollTop=oldTop+(feed.scrollHeight-oldHeight);loadingMore=false;}
  else if(firstRender||autoScroll||nearBottom){scrollBottom();firstRender=false;autoScroll=false;}
  else feed.scrollTop=previousTop;
 }
 more.addEventListener('click',()=>{if(!active()||!ready||loadingMore)return;oldHeight=feed.scrollHeight;oldTop=feed.scrollTop;loadingMore=true;historyLimit+=60;more.disabled=true;startMessages()});
 function beginReply(m){replyId=m.id;replyText.textContent=m.authorName+': '+excerpt(m);reply.hidden=false;text.focus()}
 function clearReply(){replyId='';reply.hidden=true;replyText.textContent=''}
 $('clubChatCancelReply').addEventListener('click',clearReply);
 $('clubChatRemovePhoto').addEventListener('click',()=>{photoToken++;photoBusy=false;photo='';file.value='';attachment.hidden=true;attachmentImage.removeAttribute('src');updateControls()});
 file.addEventListener('change',async()=>{
  const f=file.files?.[0];if(!f||!active())return;const token=epoch,seq=++photoToken;photoBusy=true;notify('Подготавливаем фотографию…');updateControls();
  try{const result=await compressPhoto(f);if(token===epoch&&seq===photoToken&&active()){photo=result;attachmentImage.src=photoSrc(result);attachment.hidden=false;notify('')}}
  catch(e){if(token===epoch&&seq===photoToken&&active())notify(e.message||'Не удалось открыть фото.')}
  finally{if(token===epoch&&seq===photoToken){photoBusy=false;file.value='';updateControls()}}
 });
 $('clubChatAttach').addEventListener('click',()=>{if(!photoBusy&&!sendBusy&&active())file.click()});
 $('clubChatEmoji').addEventListener('click',()=>{emoji.hidden=!emoji.hidden});
 for(const symbol of ['🤍','❤️','🌹','✨','😊','🥰','🙏','🌷','💛','😍','🌸','🫶'])emoji.append(button(symbol,()=>{const start=text.selectionStart??text.value.length,end=text.selectionEnd??start;if(text.value.length-(end-start)+symbol.length<=3000){text.setRangeText(symbol,start,end,'end');text.focus()}emoji.hidden=true},'club-chat-emoji-item'));
 text.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&window.matchMedia('(min-width:801px)').matches){e.preventDefault();if(!send.disabled)form.requestSubmit()}});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!active()||!ready||sendBusy||photoBusy)return;
  const value=text.value.trim();if(!value&&!photo)return;if(value.length>3000){notify('Сообщение не должно превышать 3000 символов.');return}
  const token=epoch,session=chatSession,key=identity.key;sendBusy=true;updateControls();notify('Отправляем…');
  try{await addDoc(collection(db,'clubChatMessages'),{authorId:key,authorName:identity.name,text:value,photo,replyId,reactions:{},createdAt:serverTimestamp()});
   if(token===epoch&&session===chatSession&&active()&&identity.key===key){text.value='';photo='';attachment.hidden=true;attachmentImage.removeAttribute('src');clearReply();emoji.hidden=true;notify('');autoScroll=true;scrollBottom()}}
  catch(e){if(token===epoch&&session===chatSession&&active())notify(e.code==='permission-denied'?'Не удалось отправить. Проверьте доступ или ответ на сообщение.':'Не удалось отправить сообщение. Повторите.')}
  finally{if(token===epoch&&session===chatSession){sendBusy=false;updateControls()}}
 });
 async function react(m){if(!active())return;const token=epoch,key=identity.key;try{await runTransaction(db,async tx=>{const s=await tx.get(msgRef(m.id));if(!s.exists())return;const map={...s.data().reactions};if(map[key]===true)delete map[key];else map[key]=true;tx.update(msgRef(m.id),{reactions:map})})}catch{if(token===epoch&&active())notify('Не удалось сохранить реакцию.')}}
 async function pinMessage(id){if(!active()||!admin())return;const token=epoch;try{await setDoc(pinRef(),{messageId:id,updatedAt:serverTimestamp()})}catch{if(token===epoch&&active())notify('Не удалось изменить закреплённое сообщение.')}}
 unpin.addEventListener('click',()=>void pinMessage(''));
 async function remove(m){if(!active()||(!admin()&&!own(m))||!confirm('Удалить сообщение из гостиной?'))return;const token=epoch;try{await runTransaction(db,async tx=>{const s=await tx.get(msgRef(m.id));if(s.exists())tx.delete(msgRef(m.id))});if(token===epoch&&replyId===m.id)clearReply()}catch{if(token===epoch&&active())notify('Не удалось удалить сообщение.')}}
 $('clubChatPhotoClose').addEventListener('click',()=>lightbox.close());lightbox.addEventListener('close',()=>lightboxImg.removeAttribute('src'));lightbox.addEventListener('click',e=>{if(e.target===lightbox)lightbox.close()});
 avatarInput.addEventListener('change',async()=>{
  const f=avatarInput.files?.[0];if(!f||!identity||avatarBusy)return;const token=epoch,key=identity.key;avatarBusy=true;profile();avatarMessage.textContent='Подготавливаем фото…';
  try{const data=await compressPhoto(f,true);if(token!==epoch||identity?.key!==key)return;await setDoc(avatarRef(key),{photo:data,updatedAt:serverTimestamp()});if(token===epoch)avatarMessage.textContent='Фото сохранено.'}
  catch(e){if(token===epoch)avatarMessage.textContent=e.message||'Не удалось сохранить фото.'}
  finally{if(token===epoch){avatarBusy=false;avatarInput.value='';profile()}}
 });
 avatarRemove.addEventListener('click',async()=>{if(!identity||avatarBusy)return;const token=epoch,key=identity.key;avatarBusy=true;profile();try{await setDoc(avatarRef(key),{photo:'',updatedAt:serverTimestamp()});if(token===epoch)avatarMessage.textContent='Фото удалено.'}catch{if(token===epoch)avatarMessage.textContent='Не удалось удалить фото.'}finally{if(token===epoch){avatarBusy=false;profile()}}});
 return{setIdentity,setMode,clear};
}
