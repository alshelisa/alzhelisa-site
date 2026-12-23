import { collection,doc,onSnapshot,addDoc,runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {categoryOrder} from './club-video-model.js';
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const b=(text,fn)=>{const n=e('button',text,'ghost');n.type='button';n.addEventListener('click',fn);return n};
export function mountEventCategoryAdmin({db,auth,root}){
 const $=id=>root.querySelector('#'+id),list=$('clubEventCategoryList'),add=$('clubEventCategoryAdd'),message=$('clubEventCategoryMessage');
 const col=collection(db,'clubEventCategories'),ref=id=>doc(db,'clubEventCategories',id),allowed=()=>auth.currentUser?.email==='admin@alzhelisa.ru';
 let items=[],ready=false,stop=null,busy=false,epoch=0,error=false;
 function msg(v){message.textContent=v}
 function render(){
  add.disabled=!ready||busy;
  list.replaceChildren();
  if(!ready){list.append(e('p',error?'Не удалось загрузить категории.':'Загрузка…','club-admin-muted'));return}
  if(!items.length){list.append(e('p','Категорий пока нет. В ленте публикаций доступна постоянная категория «Все публикации».','club-admin-muted'));return}
  items.forEach((item,i)=>{
   const row=e('div',null,'club-admin-row'),name=e('h4',item.name),actions=e('div',null,'club-admin-actions');
   for(const [text,action,disabled] of [['↑',()=>void move(item,-1),i===0],['↓',()=>void move(item,1),i===items.length-1],['Переименовать',()=>void edit(item),false],['Удалить',()=>void remove(item),false]]){
    const button=b(text,action);button.disabled=busy||disabled;if(text==='↑')button.setAttribute('aria-label','Переместить выше: '+item.name);if(text==='↓')button.setAttribute('aria-label','Переместить ниже: '+item.name);actions.append(button);
   }
   row.append(name,actions);list.append(row);
  });
 }
 function start(){if(stop||!allowed())return;const token=++epoch;ready=false;error=false;render();stop=onSnapshot(col,{includeMetadataChanges:true},s=>{
  if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;items=s.docs.map(x=>({id:x.id,...x.data()})).sort(categoryOrder);ready=true;render();
 },()=>{if(token!==epoch)return;ready=false;error=true;items=[];render()})}
 function clear(){epoch++;stop?.();stop=null;items=[];ready=busy=error=false;msg('');render()}
 async function action(work,done){if(!allowed()||!ready||busy)return;const token=epoch;busy=true;msg('Сохраняем…');render();try{await work();if(token===epoch)msg(done)}catch(err){if(token===epoch)msg(err.message||'Не удалось сохранить.')}finally{if(token===epoch){busy=false;render()}}}
 function inputName(previous=''){const value=prompt('Название категории',previous);if(value===null)return null;const name=value.trim();if(!name||name.length>60){msg('Введите название до 60 символов.');return null}if(name.toLowerCase()==='все публикации'||items.some(x=>x.name.toLowerCase()===name.toLowerCase()&&x.name!==previous)){msg('Такая категория уже есть.');return null}return name}
 async function create(){if(!allowed()||busy||!ready)return;const name=inputName();if(!name)return;await action(()=>addDoc(col,{name,order:Math.max(0,...items.map(x=>x.order))+1000}),'Категория создана.')}
 async function edit(item){if(!allowed()||busy||!ready)return;const name=inputName(item.name);if(!name||name===item.name)return;await action(()=>runTransaction(db,async tx=>{const s=await tx.get(ref(item.id));if(!s.exists())throw Error('Категория удалена.');tx.update(ref(item.id),{name})}),'Название изменено.')}
 async function remove(item){if(!allowed()||busy||!ready||!confirm('Удалить категорию «'+item.name+'»? Публикации останутся в разделе «Все публикации».'))return;await action(()=>runTransaction(db,async tx=>{const s=await tx.get(ref(item.id));if(s.exists())tx.delete(ref(item.id))}),'Категория удалена. Публикации остаются в ленте публикаций.')}
 async function move(item,direction){
  const i=items.findIndex(x=>x.id===item.id),other=items[i+direction];if(!other)return;
  await action(()=>runTransaction(db,async tx=>{
   const [a,c]=await Promise.all([tx.get(ref(item.id)),tx.get(ref(other.id))]);
   if(!a.exists()||!c.exists()||a.data().order!==item.order||c.data().order!==other.order)throw Error('Порядок уже изменился. Попробуйте ещё раз.');
   if(item.order===other.order){tx.update(ref(item.id),{order:item.order+direction})}
   else{tx.update(ref(item.id),{order:other.order});tx.update(ref(other.id),{order:item.order})}
  }),'Порядок изменён.');
 }
 add.addEventListener('click',()=>void create());return{start,clear};
}
