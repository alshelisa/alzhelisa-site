import { collection,doc,onSnapshot,addDoc,runTransaction,serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {parseRutube,rutubeLink,rutubeEmbed,rutubeThumbnail,categoryOrder,latestFirst} from './club-video-model.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,click,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',click);return b};
export function mountClubVideos({db,root}){
 const $=id=>root.querySelector('#'+id),categoriesBar=$('clubVideoCategories'),grid=$('clubVideoGrid'),empty=$('clubVideoEmpty'),emptyText=$('clubVideoEmptyText'),plus=$('clubVideoAdd'),formDialog=$('clubVideoFormDialog'),playerDialog=$('clubVideoPlayerDialog'),form=$('clubVideoForm'),status=$('clubVideoStatus'),formMessage=$('clubVideoFormMessage');
 const playerFrame=$('clubVideoFrame'),playerTitle=$('clubVideoPlayerTitle'),playerDescription=$('clubVideoPlayerDescription');
 const durations=new Map();
 let active=false,admin=false,epoch=0,stops=[],categories=[],videos=[],categoryReady=false,videoReady=false,error=false,filter='',editing=null,watching=null,busy=false,priorFocus=null;
 const col=name=>collection(db,name),catRef=id=>doc(db,'clubVideoCategories',id),videoRef=id=>doc(db,'clubVideos',id);
 const closeDialog=d=>{if(d.open)d.close()};
 function closePlayer(){playerFrame.replaceChildren();watching=null;closeDialog(playerDialog)}
 function closeForm(){editing=null;form.reset();formMessage.textContent='';closeDialog(formDialog)}
 playerDialog.addEventListener('close',()=>{playerFrame.replaceChildren();watching=null;if(priorFocus?.isConnected)priorFocus.focus({preventScroll:true});else grid.querySelector('.club-video-open')?.focus({preventScroll:true});priorFocus=null});
 formDialog.addEventListener('close',()=>{editing=null;form.reset();formMessage.textContent=''});
 for(const d of [playerDialog,formDialog])d.addEventListener('click',e=>{if(e.target===d&&!busy){if(d===playerDialog)closePlayer();else closeForm()}});
 $('clubVideoPlayerClose').addEventListener('click',closePlayer);
 $('clubVideoFormClose').addEventListener('click',()=>{if(!busy)closeForm()});
 $('clubVideoCancel').addEventListener('click',()=>{if(!busy)closeForm()});
 formDialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 function manage(value){admin=value===true;if(!admin)closeForm();render()}
 function setVisible(value){if(value===active)return;if(!value){clear();return}active=true;const own=++epoch;render();
  const listen=(name,receive)=>onSnapshot(col(name),{includeMetadataChanges:true},s=>{
   if(own!==epoch||!active||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
   receive(s.docs.map(x=>({id:x.id,...x.data()})));render();
  },()=>{if(own!==epoch||!active)return;error=true;categories=[];videos=[];closePlayer();closeForm();render()});
  stops=[listen('clubVideoCategories',data=>{categories=data.sort(categoryOrder);categoryReady=true;if(filter&&!categories.some(x=>x.id===filter))filter='';if(formDialog.open)updateSelect(form.elements.category.value)}),
    listen('clubVideos',data=>{videos=data.sort(latestFirst);videoReady=true;if(watching&&!videos.some(x=>x.id===watching))closePlayer()})];
 }
 function clear(){
  active=false;epoch++;$('clubVideoSave').disabled=false;for(const stop of stops)stop();stops=[];categories=[];videos=[];durations.clear();categoryReady=videoReady=false;error=false;filter='';busy=false;closePlayer();closeForm();status.textContent='';render();
 }
 function updateSelect(selected=''){
  const select=form.elements.category;select.replaceChildren();
  const option=el('option','Без подкатегории');option.value='';select.append(option);
  for(const c of categories){const o=el('option',c.name);o.value=c.id;select.append(o)}
  select.value=categories.some(c=>c.id===selected)?selected:'';
 }
 function render(){
  plus.hidden=!active||!admin;plus.disabled=!categoryReady||!videoReady||error;
  categoriesBar.replaceChildren();grid.replaceChildren();empty.hidden=true;status.textContent='';
  if(!active)return;
  if(error){empty.hidden=false;emptyText.textContent='Не удалось загрузить видеотеку. Откройте раздел ещё раз.';return}
  if(!categoryReady||!videoReady){empty.hidden=false;emptyText.textContent='Загружаем видеотеку…';return}
  for(const c of [{id:'',name:'Все видео'},...categories]){
   const b=btn(c.name,()=>{filter=c.id;render()},'club-video-filter');b.setAttribute('aria-pressed',String(filter===c.id));categoriesBar.append(b);
  }
  const shown=videos.filter(v=>!filter||v.categoryId===filter);
  if(!shown.length){empty.hidden=false;emptyText.textContent=filter?'В этой подкатегории пока нет роликов.':'Видеотека пока пуста.';return}
  for(const v of shown){
   const card=el('article',null,'club-video-card'),open=btn(null,()=>openPlayer(v,open),'club-video-open');
   open.setAttribute('aria-label','Смотреть: '+v.title);
   const photo=el('div',null,'club-video-photo'),image=el('img');image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';
   image.addEventListener('error',()=>{image.remove()}, {once:true});const src=rutubeThumbnail(v);if(src){image.src=src;photo.append(image)}
   const seconds=Number(v.duration||durations.get(v.id)||0);if(Number.isFinite(seconds)&&seconds>0){const t=Math.floor(seconds);photo.append(el('span',Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),'club-video-duration'))}
   const play=el('span','▶','club-video-play');play.setAttribute('aria-hidden','true');photo.append(play);open.append(photo);
   const body=el('div',null,'club-video-body'),category=categories.find(c=>c.id===v.categoryId);
   if(category)body.append(el('span',category.name,'club-video-category'));
   const title=el('h3'),titleButton=btn(v.title,()=>openPlayer(v,titleButton),'club-video-title');titleButton.setAttribute('aria-label','Смотреть: '+v.title);title.append(titleButton);body.append(title);
   const description=v.description||'';
   if(description){
    const summary=description.length>500?description.slice(0,500).replace(/\s+\S*$/,'')+'…':description;
    body.append(el('p',summary,'club-video-description'));
    if(description.length>500)body.append(btn('Подробнее →',()=>openPlayer(v,open),'club-video-more'));
   }
   card.append(open,body);
   if(admin){const actions=el('div',null,'club-video-actions');actions.append(btn('Редактировать',()=>openForm(v),'club-video-small'),btn('Удалить',()=>void removeVideo(v),'club-video-small club-video-danger'));card.append(actions)}
   grid.append(card);
  }
 }
 function openPlayer(v,focus){
  if(!active||error)return;const src=rutubeEmbed(v);if(!src)return;
  priorFocus=focus;watching=v.id;playerTitle.textContent=v.title;playerDescription.textContent=v.description||'';playerDescription.hidden=!v.description;playerFrame.replaceChildren();
  const iframe=el('iframe');iframe.src=src;iframe.title=v.title;iframe.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';iframe.allowFullscreen=true;iframe.setAttribute('allowfullscreen','');iframe.referrerPolicy='strict-origin-when-cross-origin';playerFrame.append(iframe);playerDialog.showModal();
 }
 // RUTUBE reports the actual duration after player initialization. Cache it;
 // only the club administrator can save that metadata for the whole catalog.
 window.addEventListener('message',event=>{
  if(!active||!watching||event.origin!=='https://rutube.ru'||event.source!==playerFrame.querySelector('iframe')?.contentWindow)return;
  let message;try{message=typeof event.data==='string'?JSON.parse(event.data):event.data}catch{return}
  if(!['player:durationChange','player:playOptionLoaded','player:playOptionsLoaded'].includes(message?.type))return;
  const duration=Math.round(Number(message.data?.duration));if(!Number.isFinite(duration)||duration<1||duration>86400)return;
  const video=videos.find(v=>v.id===watching);if(!video||video.duration||durations.get(video.id))return;
  durations.set(video.id,duration);render();
  if(admin){void runTransaction(db,async tx=>{const s=await tx.get(videoRef(video.id));if(s.exists()&&!s.data().duration&&s.data().videoId===video.videoId&&s.data().accessKey===video.accessKey)tx.update(videoRef(video.id),{duration,updatedAt:serverTimestamp()})}).catch(()=>{})}
 });
 function openForm(v=null){
  if(!admin||!active||busy||!categoryReady||!videoReady||error)return;
  editing=v;form.reset();formMessage.textContent='';$('clubVideoFormTitle').textContent=v?'Редактировать ролик':'Добавить ролик';
  form.elements.title.value=v?.title||'';form.elements.link.value=v?rutubeLink(v):'';form.elements.description.value=v?.description||'';updateSelect(v?.categoryId||filter);
  formDialog.showModal();form.elements.title.focus();
 }
 plus.addEventListener('click',()=>openForm());
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!admin||!active||busy||error)return;
  const title=form.elements.title.value.trim(),description=form.elements.description.value.trim(),categoryId=form.elements.category.value;
  let data;try{if(!title||title.length>150||description.length>2500)throw Error('Введите название (до 150 символов) и описание (до 2500).');if(categoryId&&!categories.some(c=>c.id===categoryId))throw Error('Подкатегория удалена. Выберите другую.');data={title,description,categoryId,...parseRutube(form.elements.link.value)}}catch(err){formMessage.textContent=err.message;return}
  const current=editing,own=epoch;busy=true;$('clubVideoSave').disabled=true;formMessage.textContent='Сохраняем…';
  try{
   if(current)await runTransaction(db,async tx=>{const s=await tx.get(videoRef(current.id));if(!s.exists())throw Error('Видео уже удалено.');tx.update(videoRef(current.id),{...data,duration:s.data().videoId===data.videoId&&s.data().accessKey===data.accessKey?(s.data().duration||0):0,updatedAt:serverTimestamp()})});
   else await addDoc(col('clubVideos'),{...data,duration:0,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
   if(own===epoch&&active){filter=categoryId;closeForm();render()}
  }catch(err){if(own===epoch&&active)formMessage.textContent=err.message||'Не удалось сохранить видео.'}
  finally{if(own===epoch){busy=false;$('clubVideoSave').disabled=false;}}
 });
 async function removeVideo(v){
  if(!active||!admin||busy||!confirm('Удалить ролик «'+v.title+'» из видеотеки? Само видео на RUTUBE останется.'))return;
  const own=epoch;busy=true;
  try{await runTransaction(db,async tx=>{const s=await tx.get(videoRef(v.id));if(s.exists())tx.delete(videoRef(v.id))});if(own===epoch&&watching===v.id)closePlayer()}
  catch(e){if(own===epoch)status.textContent=e.message||'Не удалось удалить видео.'}
  finally{if(own===epoch)busy=false}
 }
 return {setVisible,manage,clear};
}
