// Shared Russian telephone mask. +7 is always visible; the remaining ten digits are editable.
export const PHONE_PREFIX='+7';
export const validPhone=value=>/^\+7-\d{3}-\d{3}-\d{2}-\d{2}$/.test(String(value||''));
const digits=value=>String(value??'').replace(/\D/g,'');
export function phoneDigits(value){
 const text=String(value??'').trim(),all=digits(text);
 return ((/^(?:\+7|7-)/.test(text)||(all.length===11&&/^[78]/.test(all)))?all.slice(1):all).slice(0,10);
}
export function formatPhoneDigits(value){
 const d=digits(value).slice(0,10);
 return PHONE_PREFIX+[d.slice(0,3),d.slice(3,6),d.slice(6,8),d.slice(8,10)].filter(Boolean).map(p=>'-'+p).join('');
}
export const formatPhone=value=>formatPhoneDigits(phoneDigits(value));
function position(value,index){
 if(index<=0)return 2;
 let n=0;
 for(let i=2;i<value.length;i++)if(/\d/.test(value[i])&&++n===index)return i+1;
 return value.length;
}
export function editPhone(value,start,end,insert='',operation='insert'){
 const d=phoneDigits(value);
 let a=digits(value.slice(2,Math.max(2,start))).length,b=digits(value.slice(2,Math.max(2,end))).length;
 a=Math.min(a,d.length);b=Math.max(a,Math.min(b,d.length));
 let x=digits(insert);
 if(operation==='backward'&&a===b&&a>0)a--;
 if(operation==='forward'&&a===b&&b<d.length)b++;
 if(operation!=='insert')x='';
 x=x.slice(0,Math.max(0,10-(d.length-(b-a))));
 const updated=formatPhoneDigits(d.slice(0,a)+x+d.slice(b));
 return {value:updated,caret:position(updated,a+x.length)};
}
export function attachPhoneMask(input){
 input.type='tel';input.inputMode='numeric';input.autocomplete='tel';input.maxLength=16;
 input.value=formatPhone(input.value);
 function update(value,caret,notify=true){
  input.value=value;
  if(caret!==undefined)input.setSelectionRange(caret,caret);
  if(notify)input.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function edit(operation,text=''){
  const result=editPhone(input.value,input.selectionStart??input.value.length,input.selectionEnd??input.value.length,text,operation);
  update(result.value,result.caret);
 }
 input.addEventListener('beforeinput',e=>{
  if(!e.cancelable||e.isComposing)return;
  if(e.inputType==='insertText'&&e.data!==null){
   e.preventDefault();
   if(digits(e.data))edit('insert',e.data);
  }else if(e.inputType==='deleteContentBackward'||e.inputType==='deleteContentForward'){
   e.preventDefault();edit(e.inputType==='deleteContentBackward'?'backward':'forward');
  }
 });
 input.addEventListener('paste',e=>{
  if(!e.clipboardData)return;
  e.preventDefault();
  const text=e.clipboardData.getData('text'),all=digits(text);
  if(!all)return;
  // A complete pasted telephone replaces the field, even if it was partly filled.
  if(all.length>=10||/^\+7/.test(text.trim())){const value=formatPhone(text);update(value,value.length);}
  else edit('insert',text);
 });
 input.addEventListener('input',()=>{
  const value=formatPhone(input.value);
  if(input.value!==value)update(value,value.length,false);
 });
 input.addEventListener('focus',()=>{if(input.selectionStart===input.selectionEnd&&input.selectionStart<2)input.setSelectionRange(2,2)});
 return input;
}
