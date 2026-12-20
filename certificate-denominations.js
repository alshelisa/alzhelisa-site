import {doc,onSnapshot,runTransaction} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const DEFAULT_DENOMINATIONS=Object.freeze([3000,5000,8000,10000]);
export const MAX_DENOMINATIONS=10;
export const isDenomination=n=>Number.isInteger(n)&&n>=100&&n<=100000;
const settingsDoc=db=>doc(db,'settings','certificateDenominations');
const same=(a,b)=>a.length===b.length&&a.every((n,i)=>b[i]===n);
function normalize(amounts){
 if(!Array.isArray(amounts)||amounts.length<1||amounts.length>MAX_DENOMINATIONS||
    !amounts.every(isDenomination)||new Set(amounts).size!==amounts.length)return null;
 return [...amounts].sort((a,b)=>a-b);
}
function read(snap){return snap.exists()?normalize(snap.data()?.amounts):[...DEFAULT_DENOMINATIONS];}
export function watchDenominations(db,callback){
 return onSnapshot(settingsDoc(db),{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache){callback('offline');return;}
  const amounts=read(snap);callback(amounts?'ready':'invalid',amounts);
 },()=>callback('error'));
}
function saveDenominations(db,expected,draft){
 const next=normalize(draft);
 if(!next)throw Error('Проверьте список номиналов.');
 const ref=settingsDoc(db);
 return runTransaction(db,async tx=>{
  const now=read(await tx.get(ref));
  if(!now||!same(now,expected))throw Error('Список на сайте изменился. Сбросьте правки и попробуйте снова.');
  if(!same(now,next))tx.set(ref,{amounts:next});
  return next;
 });
}
export function denominationEditor(db,host){
 const q=s=>host.querySelector(s), input=q('#denominationValue'),add=q('#denominationAdd'),
  list=q('#denominationList'),save=q('#denominationSave'),reset=q('#denominationReset'),msg=q('#denominationMessage');
 const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
 let state='loading',saved=[],draft=[],baseline=[],note='',saving=false,stop=null,epoch=0;
 const dirty=()=>!same(draft,baseline);
 const conflict=()=>dirty()&&!same(saved,baseline);
 function render(){
  const available=state==='ready'&&!saving;
  const blocked={loading:'Загружаю номиналы…',offline:'Нет связи с Firebase. Изменения пока недоступны.',invalid:'Сохранённый список повреждён. Изменения недоступны.',error:'Не удалось прочитать номиналы в Firebase.'};
  msg.textContent=blocked[state]||(saving?'Сохраняю номиналы…':conflict()?'Список на сайте изменился. Сбросьте правки, чтобы получить новый список.':note);
  add.disabled=input.disabled=!available||conflict()||draft.length>=MAX_DENOMINATIONS;
  save.disabled=!available||!dirty()||conflict();reset.hidden=!dirty();reset.disabled=!available;
  list.replaceChildren();
  for(const value of draft){
   const li=document.createElement('li'),amount=document.createElement('strong'),btn=document.createElement('button');
   amount.textContent=money(value);btn.type='button';btn.className='ghost';btn.textContent='Убрать';
   btn.setAttribute('aria-label','Убрать '+money(value));btn.disabled=!available||conflict()||draft.length===1;
   btn.onclick=()=>{draft=draft.filter(n=>n!==value);note='';render();const next=list.querySelector('button:not(:disabled)');(next||input).focus();};
   li.append(amount,btn);list.append(li);
  }
 }
 function addAmount(){
  if(add.disabled)return;
  const raw=input.value.trim(),value=Number(raw);
  if(!/^\d+$/.test(raw)||!isDenomination(value)){note='Укажите целую сумму от 100 до 100 000 ₽.';render();input.focus();return;}
  if(draft.includes(value)){note='Такой номинал уже в списке.';render();input.select();return;}
  draft=normalize([...draft,value]);input.value='';note='';render();if(!input.disabled)input.focus();
 }
 add.onclick=addAmount;
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addAmount();}};
 reset.onclick=()=>{draft=[...saved];baseline=[...saved];input.value='';note='';render();input.focus();};
 save.onclick=async()=>{
  if(save.disabled)return;
  const run=epoch;saving=true;note='';render();
  try{
   const next=await saveDenominations(db,baseline,draft);
   if(run!==epoch)return;
   saved=next;draft=[...next];baseline=[...next];note='Номиналы сохранены. На сайте доступен новый список.';
  }catch(e){if(run===epoch)note=e.message||'Не удалось сохранить номиналы.';}
  finally{if(run===epoch){saving=false;render();}}
 };
 return {
  start(){
   this.clear();const run=epoch;
   stop=watchDenominations(db,(status,next)=>{
    if(run!==epoch)return;
    state=status;
    if(next){const pending=dirty();saved=next;if(!pending||same(next,draft)){draft=[...next];baseline=[...next];}}
    render();
   });
  },
  clear(){epoch++;stop?.();stop=null;state='loading';saving=false;saved=[];draft=[];baseline=[];input.value='';note='';render();}
 };
}
