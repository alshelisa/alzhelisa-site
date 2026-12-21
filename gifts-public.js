import {watchConfig,watchProducts,points,picture,giftSteps} from './gifts-data.js?v=2';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const stepTitles=[...document.querySelectorAll('[data-gift-step-title]')];
function paintSteps(config){
 giftSteps(config).forEach((value,i)=>{
  const title=stepTitles[i];if(!title)return;
  const [first,...rest]=value.split('\n');
  title.textContent=first;
  const description=title.nextElementSibling;
  description.textContent=rest.join('\n');
  description.hidden=rest.length===0;
 });
}
const decor=document.getElementById('giftArtTemplate');
const view=document.querySelector('#giftView');
const state=document.querySelector('#giftState');
const dialog=document.querySelector('#giftDialog');
const dialogBody=dialog?.querySelector('#giftDialogContent');
let openedId=null,backdropDown=false;
function closeGift(){if(dialog?.open)dialog.close();}
if(dialog){
 dialog.querySelector('.gift-dialog-close').addEventListener('click',closeGift);
 dialog.addEventListener('pointerdown',e=>{backdropDown=e.target===dialog;});
 dialog.addEventListener('click',e=>{if(e.target===dialog&&backdropDown)closeGift();});
 dialog.addEventListener('close',()=>{
  const id=openedId;
  openedId=null;
  dialogBody.replaceChildren();
  const trigger=[...document.querySelectorAll('#giftProducts .gift-open')].find(button=>button.dataset.gift===id);
  if(trigger?.isConnected&&!view.hidden)trigger.focus({preventScroll:true});
 });
}
const links=document.querySelectorAll('[data-gift-visibility]');
const hideLinks=hide=>links.forEach(x=>x.hidden=hide);
let stop=null,lastEnabled=null,cycle=0,settings={enabled:false,featured:''},items=null;
function art(src){
 const box=el('div','','gift-art'),img=picture(src);
 if(img)box.append(img);else if(decor)box.append(decor.content.cloneNode(true));
 return box;
}
function details(item,large=false){
 const b=el('div','','gift-detail'),heading=el(large?'h2':'h3',item.name);
 if(large)heading.id='giftDialogTitle';
 b.append(heading);
 if(item.description)b.append(el('p',item.description,'gift-desc'));
 const meta=el('div','','gift-meta');
 meta.append(el('strong',points(item.points),'gift-price'));
 if(item.inStock===true)meta.append(el('span','В наличии','gift-stock'));
 b.append(meta);
 return b;
}
function renderGiftDialog(item){
 dialogBody.replaceChildren(art(item.image),details(item,true));
}
function card(item){
 const a=el('article','','gift-card'),button=el('button','','gift-open');
 button.type='button';button.dataset.gift=item.id;
 button.setAttribute('aria-label','Открыть подарок: '+item.name);
 button.setAttribute('aria-haspopup','dialog');
 button.addEventListener('click',()=>{
  if(dialog.open)return;
  openedId=item.id;
  renderGiftDialog(item);
  dialog.showModal();
 });
 a.append(art(item.image),details(item),button);
 return a;
}
function stateText(text){
 if(!view)return;view.hidden=true;closeGift();state.hidden=false;state.querySelector('p').textContent=text;
}
function paint(){
 if(!view||!settings.enabled||!items)return;
 state.hidden=true;view.hidden=false;
 const list=document.querySelector('#giftProducts'),feature=document.querySelector('#giftFeature'),hero=document.querySelector('#giftHero');
 const featured=items.find(x=>x.id===settings.featured);
 feature.replaceChildren();feature.hidden=!featured;hero.classList.toggle('with-feature',!!featured);
 if(featured){
  const imageBox=art(featured.image),caption=el('div','','gift-feature-caption'),price=el('div','','gift-feature-price');
  imageBox.append(el('span','Акция дня','gift-ribbon'));
  price.append(el('strong',points(featured.points),'gift-price'),el('small','Цена подарка'));
  caption.append(el('h2',featured.name),price);feature.append(imageBox,caption);
 }
 list.replaceChildren(...items.map(card));
 if(dialog.open){
  const current=items.find(item=>item.id===openedId);
  if(current)renderGiftDialog(current);
  else closeGift();
 }
 document.querySelector('#giftEmpty').hidden=items.length!==0;
 document.querySelector('#giftJump').hidden=items.length===0;
}
watchConfig(x=>{
 settings=x;paintSteps(x);const enabled=x.enabled===true;hideLinks(!enabled);
 if(!view)return;
 if(enabled===lastEnabled){paint();return;}
 lastEnabled=enabled;const own=++cycle;stop?.();stop=null;items=null;
 if(!enabled){stateText('Витрина сейчас закрыта.');return;}
 stateText('Загружаем каталог…');
 stop=watchProducts(true,p=>{if(own===cycle){items=p;paint();}},()=>{
  if(own===cycle){items=null;stateText('Не удалось загрузить витрину. Обновите страницу.');}
 });
},()=>{cycle++;stop?.();stop=null;items=null;hideLinks(true);stateText('Не удалось загрузить витрину. Обновите страницу.');});
