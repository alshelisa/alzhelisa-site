const statusLabels={pending:'На модерации',published:'Опубликован',rejected:'Отклонён'};
const stamp=ts=>ts?.toMillis?.()??0;
export function reviewPayload({name,rating,text},createdAt){
 name=String(name??'').trim();text=String(text??'').trim();rating=Number(rating);
 if(!name||name.length>60||!text||text.length>1000||!Number.isInteger(rating)||rating<1||rating>5)return null;
 return {name,rating,text,status:'pending',createdAt};
}
export function reviewTransition(from,to){
 return (from==='pending'&&(to==='published'||to==='rejected')) ||
        (from==='published'&&to==='rejected') || (from==='rejected'&&to==='published');
}
const readRows=snapshot=>snapshot.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>stamp(b.createdAt)-stamp(a.createdAt)||a.id.localeCompare(b.id));
const wellFormed=r=>typeof r.name==='string'&&typeof r.text==='string'&&Number.isInteger(r.rating)&&r.rating>=1&&r.rating<=5&&Object.hasOwn(statusLabels,r.status);
function node(tag,className,text){
 const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;
}
function stars(r){
 const n=node('span','az-review-stars','★'.repeat(r.rating)+'☆'.repeat(5-r.rating));
 n.setAttribute('role','img');n.setAttribute('aria-label',r.rating+' из 5');return n;
}
export function mountPublicReviews(host,{watch,submit,now}){
 const by=s=>host.querySelector(s);
 const strip=by('#az-reviews-strip'),state=by('#az-reviews-state'),form=by('#az-review-form'),msg=by('#az-review-message');
 const send=by('#az-review-send'),modal=by('#az-review-dialog'),rating=by('#az-review-rating');
 const paintRating=value=>rating.querySelectorAll('label').forEach((label,i)=>label.toggleAttribute('data-lit',i<value));
 form.addEventListener('change',()=>paintRating(Number(new FormData(form).get('rating'))));
 let writing=false,opener;
 modal.addEventListener('close',()=>{if(opener?.isConnected)opener.focus()});
 modal.querySelector('[data-review-close]').addEventListener('click',()=>modal.close());
 watch(snapshot=>{
  const rows=readRows(snapshot).filter(r=>wellFormed(r)&&r.status==='published');
  if(snapshot.metadata?.fromCache&&!rows.length){state.textContent='Загружаем отзывы…';return}
  const focused=strip.contains(document.activeElement);
  const previous=strip.scrollLeft;
  strip.replaceChildren(...rows.map(r=>{
   const article=node('article','az-gallery-card az-review-card');
   article.append(stars(r),node('h3','az-review-name',r.name));
   const chars=Array.from(r.text);
   article.append(node('p','az-review-quote',chars.length>140?chars.slice(0,140).join('').trimEnd()+'…':r.text));
   if(chars.length>140){
    const button=node('button','az-review-more','Читать полностью');button.type='button';
    button.addEventListener('click',()=>{
     opener=button;modal.querySelector('h3').textContent=r.name;
     modal.querySelector('.az-review-full').textContent=r.text;
     modal.querySelector('.az-review-dialog-rating').replaceChildren(stars(r));modal.showModal();
    });article.append(button);
   }
   return article;
  }));
  strip.hidden=!rows.length;strip.scrollLeft=previous;
  if(focused&&rows.length)strip.focus({preventScroll:true});
  state.textContent=rows.length?'':'Отзывов пока нет. Поделитесь своими впечатлениями!';state.hidden=!!rows.length;
  strip.dispatchEvent(new Event('az-gallery-refresh'));
 },()=>{strip.replaceChildren();strip.hidden=true;state.hidden=false;state.textContent='Не удалось загрузить отзывы. Обновите страницу.';strip.dispatchEvent(new Event('az-gallery-refresh'))});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(writing)return;
  const values=Object.fromEntries(new FormData(form)),data=reviewPayload(values,now());
  if(!data){msg.textContent='Укажите имя, поставьте оценку и напишите отзыв.';return;}
  writing=true;send.disabled=true;msg.textContent='Отправляем отзыв…';
  const slow=setTimeout(()=>{msg.textContent='Ждём подтверждения отправки. Не закрывайте страницу.';},8000);
  try{await submit(data);form.reset();paintRating(0);msg.textContent='Спасибо! Ваш отзыв отправлен на модерацию.';}
  catch{msg.textContent='Не удалось отправить отзыв. Проверьте подключение и попробуйте снова.';}
  finally{clearTimeout(slow);writing=false;send.disabled=false;}
 });
}
export function mountAdminReviews({host,badge,watch,moderate}){
 const list=host.querySelector('[data-review-list]'),filter=host.querySelector('[data-review-filter]');
 const state=host.querySelector('[data-review-state]'),msg=host.querySelector('[data-review-action-msg]');
 let unsubscribe=null,rows=[],stage='loading',generation=0;
 const busy=new Set();
 const buttonsFor={pending:[['published','Опубликовать'],['rejected','Отклонить']],published:[['rejected','Снять с публикации']],rejected:[['published','Опубликовать']]};
 const emptyFor={pending:'Нет отзывов на модерации.',published:'Опубликованных отзывов пока нет.',rejected:'Отклонённых отзывов нет.'};
 function paint(){
  const count=rows.filter(r=>r.status==='pending').length;
  badge.textContent=count;badge.classList.toggle('hidden',!count);
  const visible=rows.filter(r=>r.status===filter.value);
  const focused=list.contains(document.activeElement)?document.activeElement.dataset.reviewAction:null;
  const content=visible.map(r=>{
   const card=node('article','box az-moderation-card'),top=node('div','az-moderation-title');
   const when=r.createdAt?.toDate?.();
   top.append(node('h3','',r.name),node('span','msg',when?new Intl.DateTimeFormat('ru',{dateStyle:'medium',timeZone:'Asia/Yekaterinburg'}).format(when):''));
   card.append(top,stars(r),node('p','az-review-full',r.text));
   const actions=node('div','btns');
   for(const [to,title] of buttonsFor[r.status]){
    const button=node('button',to==='rejected'?'ghost':'',title);button.type='button';
    button.dataset.reviewAction=r.id+':'+to;button.disabled=busy.has(r.id);
    button.addEventListener('click',async ()=>{
     if(busy.has(r.id)||!reviewTransition(r.status,to))return;
     const epoch=generation;
     busy.add(r.id);for(const b of actions.querySelectorAll('button'))b.disabled=true;msg.textContent='';
     try{
      await moderate(r.id,r.status,to);
      if(epoch===generation)msg.textContent=to==='published'?'Отзыв опубликован.':r.status==='published'?'Отзыв снят с публикации.':'Отзыв отклонён.';
     }catch(e){if(epoch===generation)msg.textContent=e?.message==='review-changed'?'Статус отзыва уже изменился. Проверьте список.':'Не удалось изменить статус отзыва. Попробуйте ещё раз.';}
     finally{if(epoch===generation){busy.delete(r.id);paint();if(!list.contains(document.activeElement)&&document.activeElement===document.body)filter.focus();}}
    });
    actions.append(button);
   }
   card.append(actions);return card;
  });
  list.replaceChildren(...content);
  if(focused){const b=Array.from(list.querySelectorAll('[data-review-action]')).find(n=>n.dataset.reviewAction===focused);(b&&!b.disabled?b:filter).focus({preventScroll:true});}
  state.textContent=stage==='loading'?'Загружаем отзывы…':stage==='error'?'Не удалось загрузить отзывы. Обновите страницу.':visible.length?'':emptyFor[filter.value];
 }
 filter.addEventListener('change',()=>{msg.textContent='';paint()});
 return {
  clear(){generation++;unsubscribe?.();unsubscribe=null;rows=[];stage='loading';busy.clear();msg.textContent='';filter.value='pending';paint();},
  start(){const epoch=generation;unsubscribe=watch(snapshot=>{
   if(epoch!==generation)return;rows=readRows(snapshot).filter(wellFormed);stage=snapshot.metadata?.fromCache&&!rows.length?'loading':'ready';paint();
  },()=>{if(epoch!==generation)return;stage='error';rows=[];paint()});}
 };
}
