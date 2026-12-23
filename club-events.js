import {collection,doc,onSnapshot,addDoc,runTransaction} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {categoryOrder} from './club-video-model.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
const coverPaths={evening:'./club-event-evening.webp',book:'./club-event-book.webp',welcome:'./club-event-welcome.webp'};
const jpeg=s=>typeof s==='string'&&s.length>0&&s.length<=220000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s);
const safePhotos=p=>Array.isArray(p)?p.filter(jpeg).slice(0,3):[];
const photoSrc=s=>jpeg(s)?'data:image/jpeg;base64,'+s:'';
const demoCover=v=>Object.hasOwn(coverPaths,v?.cover)?coverPaths[v.cover]:'';
const actualDate=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const formatDate=s=>actualDate(s)?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z')):'';
const today=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Yekaterinburg'}).format(new Date());
const latest=(a,b)=>String(b.date||'').localeCompare(String(a.date||''))||b.id.localeCompare(a.id);
async function toJpeg(file){
 if(!file||!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)||file.size>20*1024*1024)throw Error('Выберите JPG, PNG, WebP или GIF размером до 20 МБ.');
 const url=URL.createObjectURL(file);let img;
 try{img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('Не удалось открыть фотографию.'));i.src=url})}
 finally{URL.revokeObjectURL(url)}
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih)throw Error('Некорректная фотография.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось обработать изображение.');
 for(let max=1280;max>=320;max=Math.round(max*.75)){
  const ratio=Math.min(1,max/Math.max(iw,ih));canvas.width=Math.max(1,Math.round(iw*ratio));canvas.height=Math.max(1,Math.round(ih*ratio));
  ctx.fillStyle='#271408';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const q of [.86,.72,.58,.45]){const s=canvas.toDataURL('image/jpeg',q).split(',')[1];if(jpeg(s))return s}
 }
 throw Error('Не удалось уменьшить фотографию.');
}
export function mountClubEvents({db,root}){
 const $=id=>root.querySelector('#'+id),bar=$('clubEventCategories'),grid=$('clubEventGrid'),empty=$('clubEventEmpty'),emptyText=$('clubEventEmptyText'),status=$('clubEventStatus'),plus=$('clubEventAdd'),detail=$('clubEventDetail'),formDialog=$('clubEventFormDialog'),form=$('clubEventForm'),msg=$('clubEventFormMessage'),photoInput=$('clubEventPhotoInput'),preview=$('clubEventPhotoPreview'),save=$('clubEventSave');
 const postRef=id=>doc(db,'clubEventPosts',id),col=name=>collection(db,name);
 let active=false,admin=false,epoch=0,stops=[],categories=[],posts=[],categoryReady=false,postReady=false,error=false,filter='',busy=false,editing=null,photoBusy=false,photoSeq=0,photos=[],cover='',viewing=null,priorFocus=null;
 const label=id=>{const c=categories.find(c=>c.id===id);return c?.name==='Новости'?'Новость':c?.name==='События'?'Событие':c?.name||'Без категории'};
 const addImage=(node,src,cls='')=>{const img=el('img',null,cls);img.alt='';img.loading='lazy';img.src=src;node.append(img);return img};
 function clearDetail(){viewing=null;$('clubEventDetailTitle').textContent='';$('clubEventDetailText').textContent='';$('clubEventDetailMeta').replaceChildren();$('clubEventDetailPhotos').replaceChildren();if(detail.open)detail.close()}
 function clearForm(){photoSeq++;photos=[];cover='';photoBusy=false;editing=null;form.reset();preview.replaceChildren();msg.textContent='';if(formDialog.open)formDialog.close()}
 detail.addEventListener('close',()=>{viewing=null;$('clubEventDetailPhotos').replaceChildren();$('clubEventDetailTitle').textContent='';$('clubEventDetailText').textContent='';$('clubEventDetailMeta').replaceChildren();if(priorFocus?.isConnected)priorFocus.focus({preventScroll:true});priorFocus=null});
 formDialog.addEventListener('close',()=>{photoSeq++;editing=null;photoBusy=false;photos=[];cover='';preview.replaceChildren();form.reset();msg.textContent=''});
 $('clubEventDetailClose').addEventListener('click',clearDetail);
 for(const id of ['clubEventCancel','clubEventFormClose'])$(id).addEventListener('click',()=>{if(!busy)clearForm()});
 for(const d of [detail,formDialog])d.addEventListener('click',e=>{if(e.target===d&&!busy){if(d===detail)clearDetail();else clearForm()}});
 formDialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 function manage(value){admin=value===true;if(!admin){clearForm();busy=false;}render()}
 function setVisible(value){
  if(value===active)return;if(!value){clear();return}active=true;const token=++epoch;render();
  const listen=(name,receive)=>onSnapshot(col(name),{includeMetadataChanges:true},s=>{if(token!==epoch||!active||s.metadata.fromCache||s.metadata.hasPendingWrites)return;receive(s.docs.map(d=>({id:d.id,...d.data()})));render()},()=>{if(token!==epoch||!active)return;error=true;posts=[];categories=[];clearDetail();clearForm();render()});
  stops=[listen('clubEventCategories',data=>{categories=data.sort(categoryOrder);categoryReady=true;if(filter&&!categories.some(c=>c.id===filter))filter='';if(formDialog.open)updateSelect(form.elements.category.value)}),listen('clubEventPosts',data=>{posts=data.sort(latest);postReady=true;if(viewing&&!posts.some(p=>p.id===viewing))clearDetail()})];
 }
 function clear(){active=false;epoch++;stops.forEach(f=>f());stops=[];categories=[];posts=[];categoryReady=postReady=error=false;filter='';busy=false;save.disabled=false;clearDetail();clearForm();status.textContent='';render()}
 function meta(v){
  const node=el('div',null,'club-event-meta'),date=el('span','▣ '+formatDate(v.date),'club-event-date'),type=el('span',label(v.categoryId),'club-event-type');node.append(date,type);return node;
 }
 function render(){
  plus.hidden=!active||!admin;plus.disabled=!categoryReady||!postReady||error||busy;bar.replaceChildren();grid.replaceChildren();empty.hidden=true;
  if(!active)return;
  if(error||!categoryReady||!postReady){empty.hidden=false;emptyText.textContent=error?'Не удалось загрузить публикации. Откройте раздел ещё раз.':'Загружаем публикации…';return}
  for(const c of [{id:'',name:'Все публикации'},...categories]){const b=btn(c.name,()=>{filter=c.id;status.textContent='';render()},'club-video-filter');b.setAttribute('aria-pressed',String(filter===c.id));bar.append(b)}
  const shown=posts.filter(p=>!filter||p.categoryId===filter);if(!shown.length){empty.hidden=false;emptyText.textContent='Публикаций пока нет.';return}
  for(const v of shown){
   const card=el('article',null,'club-event-card'),images=safePhotos(v.photos),src=photoSrc(images[0])||demoCover(v);
   const photo=btn(null,()=>openDetail(v,photo),'club-event-cover');
   photo.setAttribute('aria-label','Открыть публикацию: '+v.title);
   if(src)addImage(photo,src);
   if(images.length>1)photo.append(el('span','+'+(images.length-1)+' фото','club-event-count'));
   const body=el('div',null,'club-event-body'),description=String(v.description||'');
   const long=description.length>500;
   const short=long?description.slice(0,500).replace(/\s+\S*$/,'').trim()+'…':description;
   body.append(el('h3',v.title),el('p',short,'club-event-summary'));
   if(long){const open=btn('Читать далее →',()=>openDetail(v,open),'club-event-open');body.append(open)}
   card.append(meta(v),photo,body);
   if(admin){const actions=el('div',null,'club-event-actions');const edit=btn('Редактировать',()=>openForm(v),'club-video-small');const del=btn('Удалить',()=>void remove(v),'club-video-small club-video-danger');edit.disabled=del.disabled=busy;actions.append(edit,del);card.append(actions)}
   grid.append(card);
  }
 }
 function openDetail(v,focus){if(!active||error)return;priorFocus=focus;viewing=v.id;$('clubEventDetailTitle').textContent=v.title;$('clubEventDetailText').textContent=v.description;$('clubEventDetailMeta').replaceChildren(meta(v));const node=$('clubEventDetailPhotos');node.replaceChildren();const sources=safePhotos(v.photos).map(photoSrc);if(!sources.length&&demoCover(v))sources.push(demoCover(v));for(const src of sources)addImage(node,src);detail.showModal()}
 function updateSelect(value=''){const s=form.elements.category;s.replaceChildren();const first=el('option','Без категории');first.value='';s.append(first);for(const c of categories){const o=el('option',c.name);o.value=c.id;s.append(o)}s.value=categories.some(c=>c.id===value)?value:''}
 function updatePhotos(){preview.replaceChildren();photoInput.disabled=photoBusy||busy||photos.length>=3;save.disabled=photoBusy||busy;
  if(!photos.length&&cover){const box=el('div',null,'club-event-preview-item');addImage(box,demoCover({cover}));box.append(btn('×',()=>{cover='';updatePhotos()},'club-chat-tool'));preview.append(box)}
  for(const [i,p] of photos.entries()){const box=el('div',null,'club-event-preview-item');addImage(box,photoSrc(p));const b=btn('×',()=>{if(!busy&&!photoBusy){photos.splice(i,1);updatePhotos()}},'club-chat-tool');b.setAttribute('aria-label','Удалить фото '+(i+1));box.append(b);preview.append(box)}
 }
 function openForm(v=null){if(!active||!admin||busy||error||!categoryReady||!postReady)return;clearForm();editing=v;photos=safePhotos(v?.photos);cover=demoCover(v)?v.cover:'';form.elements.title.value=v?.title||'';form.elements.description.value=v?.description||'';form.elements.date.value=actualDate(v?.date)?v.date:today();updateSelect(v?.categoryId||filter);$('clubEventFormTitle').textContent=v?'Редактировать публикацию':'Добавить публикацию';updatePhotos();formDialog.showModal()}
 plus.addEventListener('click',()=>openForm());
 photoInput.addEventListener('change',async()=>{
  if(!active||!admin||!formDialog.open||photoBusy||busy)return;const files=[...photoInput.files];photoInput.value='';if(!files.length)return;
  if(files.length+photos.length>3){msg.textContent='Можно добавить не более трёх фотографий.';return}
  const token=epoch,seq=++photoSeq;photoBusy=true;updatePhotos();msg.textContent='Подготавливаем фотографии…';
  try{const result=[];for(const f of files)result.push(await toJpeg(f));if(token===epoch&&seq===photoSeq&&active&&admin&&formDialog.open){photos.push(...result);cover='';msg.textContent=''}}
  catch(e){if(token===epoch&&seq===photoSeq)msg.textContent=e.message||'Не удалось загрузить фото.'}
  finally{if(token===epoch&&seq===photoSeq){photoBusy=false;updatePhotos()}}
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!active||!admin||busy||photoBusy||error||!formDialog.open)return;
  const title=form.elements.title.value.trim(),description=form.elements.description.value.trim(),date=form.elements.date.value,categoryId=form.elements.category.value;
  if(!title||title.length>150||!description||description.length>5000||!actualDate(date)||categoryId&&!categories.some(c=>c.id===categoryId)){msg.textContent='Проверьте название, описание, дату и категорию.';return}
  const token=epoch,current=editing,data={title,description,date,categoryId,photos:[...photos],cover};busy=true;updatePhotos();msg.textContent='Сохраняем…';
  try{if(current)await runTransaction(db,async tx=>{const s=await tx.get(postRef(current.id));if(!s.exists())throw Error('Публикация уже удалена.');tx.set(postRef(current.id),data)});else await addDoc(col('clubEventPosts'),data);
   if(token===epoch&&active&&admin){filter=categoryId;clearForm();status.textContent='';render()}}
  catch(e){if(token===epoch&&active&&admin)msg.textContent=e.message||'Не удалось сохранить публикацию.'}
  finally{if(token===epoch){busy=false;save.disabled=false;render();if(formDialog.open)updatePhotos()}}
 });
 async function remove(v){if(!active||!admin||busy||!confirm('Удалить публикацию «'+v.title+'»?'))return;const token=epoch;busy=true;render();try{await runTransaction(db,async tx=>{const s=await tx.get(postRef(v.id));if(s.exists())tx.delete(postRef(v.id))});if(token===epoch&&viewing===v.id)clearDetail()}catch(e){if(token===epoch)status.textContent=e.message||'Не удалось удалить публикацию.'}finally{if(token===epoch){busy=false;render()}}}
 return{setVisible,manage,clear};
}
