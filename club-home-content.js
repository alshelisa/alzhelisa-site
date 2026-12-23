import { doc, onSnapshot, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const CLUB_HOME_DEFAULTS = Object.freeze({
  title: 'Мир Alzhelisa',
  description: 'Закрытое пространство для женщин, где раскрывается женственность, рождается вдохновение и крепнет любовь к себе. Здесь можно замедлиться, услышать себя, обрести гармонию и разделить свои мысли с близкими по духу женщинами.'
});
const limits={title:100,description:2000};
const valid=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
function content(data){
  return Object.fromEntries(Object.entries(limits).map(([field,max])=>[field,valid(data?.[field],max)?data[field].trim():CLUB_HOME_DEFAULTS[field]]));
}
const same=(a,b)=>a.title===b.title&&a.description===b.description;
const ref=db=>doc(db,'clubHomeContent','main');
const server=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;

// Only start after the club access is verified. Clear restores defaults immediately
// and ignores any callbacks from a previous session.
export function mountClubHomeContent({db,root}){
  const heading=root.querySelector('#clubWorldHeading'),description=root.querySelector('.club-world-copy p');
  if(!heading||!description)return {start(){},clear(){}};
  description.style.whiteSpace='pre-line';
  description.style.overflowWrap='anywhere';heading.style.overflowWrap='anywhere';
  let stop=null,epoch=0;
  function render(data){
    const value=content(data);
    heading.textContent=value.title;description.textContent=value.description;
  }
  function clear(){
    ++epoch;stop?.();stop=null;render(null);
  }
  function start(){
    if(stop)return;
    const token=++epoch;
    stop=onSnapshot(ref(db),{includeMetadataChanges:true},snapshot=>{
      if(token===epoch&&server(snapshot))render(snapshot.exists()?snapshot.data():null);
    },()=>{if(token===epoch){stop=null;render(null);}});
  }
  return {start,clear};
}

// Salon administration has read/write access; no club role writes the document.
export function mountClubHomeAdmin({db,root}){
  const form=root.querySelector('#clubHomeContentForm'),title=form.elements.title,description=form.elements.description,
    save=root.querySelector('#clubHomeContentSave'),message=root.querySelector('#clubHomeContentMessage');
  let ready=false,busy=false,stop=null,epoch=0,baseline={...CLUB_HOME_DEFAULTS},latest={...baseline};
  const draft=()=>({title:title.value.trim(),description:description.value.trim()});
  const dirty=()=>!same(draft(),baseline);
  const report=(value,error=false)=>{message.textContent=value;message.classList.toggle('err',error);};
  function controls(){title.disabled=description.disabled=!ready||busy;save.disabled=!ready||busy||!dirty();}
  function render(value){title.value=value.title;description.value=value.description;baseline={...value};}
  function clear(){
    ++epoch;stop?.();stop=null;ready=busy=false;latest={...CLUB_HOME_DEFAULTS};render(latest);report('');controls();
  }
  function start(){
    if(stop)return;
    const token=++epoch;
    ready=false;report('Загрузка…');controls();
    stop=onSnapshot(ref(db),{includeMetadataChanges:true},snapshot=>{
      if(token!==epoch||!server(snapshot))return;
      latest=content(snapshot.exists()?snapshot.data():null);
      const changedRemotely=!same(latest,baseline);
      if(!ready||!dirty()){render(latest);if(!ready)report('');}
      else if(changedRemotely&&!busy)report('Описание изменилось в другой вкладке. Отмените правки перед повторным сохранением.',true);
      ready=true;controls();
    },()=>{
      if(token!==epoch)return;
      stop=null;ready=false;report('Не удалось загрузить описание. Откройте раздел ещё раз.',true);controls();
    });
  }
  form.addEventListener('input',()=>{if(!busy&&same(latest,baseline))report('');controls();});
  root.querySelector('#clubHomeContentCancel').addEventListener('click',()=>{
    if(!ready||busy)return;
    render(latest);report('');controls();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(!ready||busy||!dirty())return;
    const value=draft();
    if(!valid(value.title,limits.title)||!valid(value.description,limits.description)){
      report('Введите заголовок (до 100 символов) и описание (до 2500 символов).',true);return;
    }
    const token=epoch,expected={...baseline};
    busy=true;report('Сохраняем…');controls();
    try{
      await runTransaction(db,async transaction=>{
        const target=ref(db),snapshot=await transaction.get(target);
        const current=content(snapshot.exists()?snapshot.data():null);
        if(!same(current,expected))throw new Error('club-home-conflict');
        transaction.set(target,{...value,updatedAt:serverTimestamp()});
      });
      if(token===epoch){latest={...value};render(latest);report('Описание сохранено.');}
    }catch(error){
      if(token===epoch)report(error?.message==='club-home-conflict'?'Описание изменилось в другой вкладке. Нажмите «Отменить», затем внесите правки заново.':'Не удалось сохранить описание. Попробуйте ещё раз.',true);
    }finally{
      if(token===epoch){busy=false;controls();}
    }
  });
  clear();
  return {start,clear};
}
