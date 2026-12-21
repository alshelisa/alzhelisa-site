import {watchConfig,watchProducts,saveConfig,saveProduct,toggleProduct,defaultConfig,points,picture,giftSteps,saveGiftSteps} from './gifts-data.js?v=2';
function el(tag,text,cls){const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;}
function sw(on,label){const t=el('button','','gift-switch');t.type='button';t.setAttribute('role','switch');t.setAttribute('aria-checked',String(on));t.setAttribute('aria-label',label);t.title=label;return t;}
async function jpeg(file){
 if(!/^image\/(jpeg|png|webp|avif)$/.test(file.type)||file.size>12*1024*1024)throw Error('Выберите JPG, PNG, WebP или AVIF до 12 МБ.');
 const url=URL.createObjectURL(file),im=new Image();try{im.src=url;await im.decode();
 if(!im.naturalWidth||!im.naturalHeight)throw Error('Не удалось прочитать изображение.');
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
 for(const size of [980,800,640,480]){
  const k=Math.min(1,size/Math.max(im.naturalWidth,im.naturalHeight));
  cv.width=Math.max(1,Math.round(im.naturalWidth*k));cv.height=Math.max(1,Math.round(im.naturalHeight*k));
  ctx.fillStyle='#2b1c13';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(im,0,0,cv.width,cv.height);
  for(const q of [.85,.73,.6]){const s=cv.toDataURL('image/jpeg',q);if(s.startsWith('data:image/jpeg;base64,')&&s.length<=320000)return s;}
 }
 throw Error('Фото не удалось сжать. Выберите другое.');
 }finally{URL.revokeObjectURL(url);}
}
export function mountGiftAdmin(root){
 const get=id=>root.querySelector('#'+id), form=get('giftForm'), list=get('giftList'), message=get('giftMsg'), formMsg=get('giftFormMsg'), feature=get('giftFeatured'), pane=get('giftConfig'), add=get('giftAdd'), selectPhoto=get('giftPhoto'), pickPhoto=get('giftPhotoPick'), thumb=get('giftThumb');
 const stepsForm=get('giftStepsForm'),stepBar=get('giftStepsBar'),stepToggle=get('giftStepsToggle'),stepCancel=get('giftStepsCancel'),stepSave=get('giftStepsSave'),stepMsg=get('giftStepsMsg'),stepFields=[1,2,3].map(i=>get('giftStep'+i));
 let draft=null,stepSaving=false,stepsOpen=false;
 function stepNote(text='',err=false){stepMsg.textContent=text;stepMsg.classList.toggle('err',err);}
 function paintSteps(){
  stepBar.hidden=!ready;
  stepsForm.hidden=!ready||!stepsOpen;
  stepToggle.setAttribute('aria-expanded',String(ready&&stepsOpen));
  stepToggle.textContent=stepsOpen?'Свернуть описание':'Редактировать описание';
  stepToggle.disabled=stepCancel.disabled=stepSaving;
  const values=draft??giftSteps(config);
  stepFields.forEach((field,i)=>{if(field.value!==values[i])field.value=values[i];field.disabled=stepSaving;});
  stepSave.disabled=!draft||stepSaving||busy;
 }
 function closeSteps(focus=false){
  draft=null;stepsOpen=false;paintSteps();if(focus)stepToggle.focus();
 }
 function cancelSteps(){
  if(stepSaving||(draft&&!window.confirm('Тексты витрины не сохранены. Закрыть без сохранения?')))return;
  stepNote();closeSteps(true);
 }
 stepToggle.onclick=()=>{
  if(!ready||stepSaving)return;
  if(stepsOpen){cancelSteps();return;}
  stepsOpen=true;stepNote();paintSteps();stepFields[0].focus();
 };
 stepCancel.onclick=cancelSteps;
 stepsForm.oninput=()=>{
  const values=stepFields.map(x=>x.value);
  draft=values.every((s,i)=>s===giftSteps(config)[i])?null:values;
  stepNote();paintSteps();
 };
 stepsForm.onsubmit=async e=>{
  e.preventDefault();if(!stepsOpen||!draft||stepSaving||busy)return;
  const values=draft.map(s=>s.trim());if(values.some(s=>!s||s.length>600)){stepNote('Заполните все три блока: до 600 символов каждый.',true);return;}
  const own=session;stepSaving=true;stepNote();paintSteps();
  try{
   await saveGiftSteps(values);
   if(own===session){config={...config,step1:values[0],step2:values[1],step3:values[2]};stepsOpen=false;draft=null;stepNote('Тексты сохранены.');}
  }catch{if(own===session)stepNote('Не удалось сохранить тексты. Проверьте подключение и права.',true);}
  finally{if(own===session){stepSaving=false;paintSteps();if(!stepsOpen)stepToggle.focus();}}
 };
 let config=defaultConfig(),items=[],ready=false,loaded=false,busy=false,version=0,unsub=[],current=null,photo='',photoJob=0,photoBusy=false,dirty={},session=0;
 function note(msg='',err=false){message.textContent=msg;message.classList.toggle('err',err);}
 const master=sw(false,'Показывать раздел «Подарки» на сайте');get('giftMainSwitch').append(master);
 function status(box,id,text){get(id).textContent=text;}
 function canDiscard(){return form.hidden||!dirty.changed||window.confirm('В товаре есть несохранённые изменения. Закрыть без сохранения?');}
 function close(){form.hidden=true;form.reset();current=null;photo='';photoJob++;photoBusy=false;dirty={};thumb.replaceChildren();thumb.hidden=true;formMsg.textContent='';}
 function thumbUpdate(){const img=picture(photo);thumb.replaceChildren();if(img){img.alt='Предпросмотр фото товара';thumb.append(img);}thumb.hidden=!img;pickPhoto.textContent=img?'Заменить фото':'Загрузить фото';get('giftPhotoClear').hidden=!img;}
 function open(x=null){if(!canDiscard())return;close();current=x;photo=x?.image||'';get('giftFormHeading').textContent=x?'Редактировать товар':'Новый товар';get('giftName').value=x?.name||'';get('giftDescription').value=x?.description||'';get('giftPoints').value=x?.points??'';get('giftInStock').checked=x?.inStock===true;form.hidden=false;thumbUpdate();get('giftName').focus();}
 function paint(){
  paintSteps();pane.hidden=!ready;add.disabled=!loaded||busy;
  master.setAttribute('aria-checked',String(config.enabled===true));master.disabled=busy||!ready;
  status(pane,'giftVisibility',config.enabled?'Витрина видна посетителям сайта.':'Витрина скрыта. Товары можно готовить заранее.');
  const choices=[new Option('Без акции','')];
  for(const x of items)choices.push(new Option(x.name+(x.visible?'':' (скрыт)'),x.id));
  feature.replaceChildren(...choices);feature.value=config.featured||'';if(feature.selectedIndex<0)feature.selectedIndex=0;feature.disabled=busy||!loaded;
  list.replaceChildren();if(!loaded||!items.length){list.append(el('p',loaded?'Товаров пока нет. Нажмите «Добавить товар».':'Загружаем товары…','gift-muted'));return;}
  for(const x of items){
   const row=el('article','','gift-row'), art=el('div','','gift-thumb'), img=picture(x.image);if(img)art.append(img);else art.textContent='✧';
   const info=el('div','','gift-info');info.append(el('h3',x.name),el('p',points(x.points)+(x.inStock===true?' · В наличии':'')+(x.id===config.featured?' · Выделен на витрине':'')));
   const actions=el('div','','gift-actions'), edit=el('button','Редактировать','ghost');edit.type='button';edit.disabled=busy;edit.onclick=()=>open(x);
   const label=el('div','','gift-inline'), t=sw(x.visible,'Показывать товар «'+x.name+'»');t.disabled=busy;t.onclick=()=>run(()=>toggleProduct(x.id,!x.visible),x.visible?'Товар скрыт.':'Товар отображается на включённой витрине.');
   label.append(t,el('span',x.visible?'Виден':'Скрыт'));actions.append(label,edit);row.append(art,info,actions);list.append(row);
  }
 }
 async function run(action,success,finish,formAction=false){
  if(busy)return;const runSession=session;busy=true;get('giftSave').disabled=true;paint();note();
  try{await action();if(runSession===session){finish?.();note(success);}}
  catch(e){if(runSession===session){if(formAction)formMsg.textContent='Не удалось сохранить. Проверьте подключение и права.';else note('Не удалось сохранить. Проверьте подключение и права.',true);}}
  finally{if(runSession===session){busy=false;get('giftSave').disabled=photoBusy;paint();}}
 }
 master.onclick=()=>{const enabled=!config.enabled;run(()=>saveConfig({enabled,featured:config.featured||''}),enabled?'Витрина включена.':'Витрина скрыта.');};
 feature.onchange=()=>{const featured=feature.value;run(()=>saveConfig({featured,enabled:config.enabled===true}),'Товар для акции обновлён.');};
 add.onclick=()=>open();
 get('giftOpenPage').addEventListener('click',()=>window.open('./gifts.html','_blank','noopener'));
 get('giftCancel').onclick=()=>{if(canDiscard())close();};
 form.oninput=()=>{dirty.changed=true;};
 get('giftPhotoClear').onclick=()=>{photoJob++;photoBusy=false;get('giftSave').disabled=busy;photo='';selectPhoto.value='';dirty.changed=true;thumbUpdate();};
 pickPhoto.onclick=()=>{if(!busy)selectPhoto.click();};
 selectPhoto.onchange=async()=>{
  const f=selectPhoto.files[0];if(!f)return;selectPhoto.value='';
  const seq=++photoJob;photoBusy=true;get('giftSave').disabled=true;formMsg.textContent='Обрабатываем фото…';
  try{const data=await jpeg(f);if(seq!==photoJob)return;photo=data;dirty.changed=true;thumbUpdate();formMsg.textContent='Фото готово.';}
  catch(e){if(seq===photoJob)formMsg.textContent=e.message||'Не удалось обработать фото.';}
  finally{if(seq===photoJob){photoBusy=false;get('giftSave').disabled=busy;}}
 };
 form.onsubmit=e=>{
  e.preventDefault();if(photoBusy||busy)return;
  const name=get('giftName').value.trim(),description=get('giftDescription').value.trim(),value=Number(get('giftPoints').value);
  if(!name||!Number.isInteger(value)||value<1||value>99999){formMsg.textContent='Укажите название и целую цену от 1 до 99 999 бонусов.';return;}
  const id=current?.id, patch={name,description,points:value,image:photo,inStock:get('giftInStock').checked};if(!id)patch.visible=false;
  run(()=>saveProduct(id,patch),id?'Товар сохранён.':'Товар добавлен и пока скрыт. Включите его тумблер, когда он будет готов.',close,true);
 };
 function clear(){draft=null;stepSaving=false;stepsOpen=false;stepNote();session++;version++;unsub.forEach(stop=>stop());unsub=[];ready=loaded=busy=false;config=defaultConfig();items=[];close();get('giftSave').disabled=false;note();paint();}
 function start(){
  clear();const stamp=version;const failed=()=>{if(stamp===version)note('Не удалось загрузить подарки. Проверьте подключение и права.',true);};
  unsub=[watchConfig(x=>{if(stamp===version){config=x;ready=true;paint();}},failed),watchProducts(false,x=>{if(stamp===version){items=x;loaded=true;paint();}},failed)];
 }
 paint();return{start,clear,requestLeave(next){if(!canDiscard()||stepSaving)return;if(draft&&!window.confirm('Тексты витрины не сохранены. Уйти без сохранения?'))return;stepNote();closeSteps();close();next();}};
}
