const header=document.getElementById('top-bar');
const menu=header?.querySelector('#menu'),burger=header?.querySelector('#burger');
function close(){menu.classList.remove('open');burger.setAttribute('aria-expanded','false');}
if(menu&&burger){
 burger.addEventListener('click',()=>{const open=menu.classList.toggle('open');burger.setAttribute('aria-expanded',String(open));});
 header.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('open')){close();burger.focus();}});
 menu.addEventListener('click',e=>{
  const link=e.target.closest('a[href]');if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
  const href=link.getAttribute('href');
  if(href.startsWith('#')){
   const target=document.getElementById(href.slice(1));
   if(target){e.preventDefault();target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  }
  close();
 });
}
