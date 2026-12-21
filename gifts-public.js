import {watchConfig,watchProducts,points,picture} from './gifts-data.js?v=1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const decor=document.getElementById('giftArtTemplate');
const view=document.querySelector('#giftView');
const state=document.querySelector('#giftState');
const links=document.querySelectorAll('[data-gift-visibility]');
const hideLinks=hide=>links.forEach(x=>x.hidden=hide);
let stop=null,lastEnabled=null,cycle=0,settings={enabled:false,featured:''},items=null;
function art(src){
 const box=el('div','','gift-art'),img=picture(src);
 if(img)box.append(img);else if(decor)box.append(decor.content.cloneNode(true));
 return box;
}
function card(item){
 const a=el('article','','gift-card'),b=el('div','','gift-detail');
 b.append(el('h3',item.name));
 if(item.description)b.append(el('p',item.description,'gift-desc'));
 b.append(el('strong',points(item.points),'gift-price'));
 a.append(art(item.image),b);return a;
}
function stateText(text){
 if(!view)return;view.hidden=true;state.hidden=false;state.querySelector('p').textContent=text;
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
 document.querySelector('#giftEmpty').hidden=items.length!==0;
 document.querySelector('#giftJump').hidden=items.length===0;
}
watchConfig(x=>{
 settings=x;const enabled=x.enabled===true;hideLinks(!enabled);
 if(!view)return;
 if(enabled===lastEnabled){paint();return;}
 lastEnabled=enabled;const own=++cycle;stop?.();stop=null;items=null;
 if(!enabled){stateText('Витрина сейчас закрыта.');return;}
 stateText('Загружаем каталог…');
 stop=watchProducts(true,p=>{if(own===cycle){items=p;paint();}},()=>{
  if(own===cycle){items=null;stateText('Не удалось загрузить витрину. Обновите страницу.');}
 });
},()=>{cycle++;stop?.();stop=null;items=null;hideLinks(true);stateText('Не удалось загрузить витрину. Обновите страницу.');});
