const local=['localhost','127.0.0.1'].includes(location.hostname);
export const endpoint=local?'http://127.0.0.1:8787':'https://ieww-pacientes-api.direcao-615.workers.dev';
let token='';
export const session=value=>{token=value;};
export async function api(path,{method='GET',data,file,raw=false}={}){
  const headers={};
  if(token) headers.Authorization='Bearer '+token;
  if(data!==undefined) headers['Content-Type']='application/json';
  if(file) headers['Content-Type']='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const r=await fetch(endpoint+'/api'+path,{headers,method,body:file??(data===undefined?undefined:JSON.stringify(data)),cache:'no-store'});
  if(!r.ok){
    const {erro}=await r.json().catch(()=>({}));
    if(r.status===503)window.dispatchEvent(new CustomEvent('servico-indisponivel',{detail:erro}));
    throw new Error(erro??'Serviço temporariamente indisponível.');
  }
  return raw?r.blob():r.json();
}
export const $=selector=>document.querySelector(selector);
export function node(tag,text,cls){
  const element=document.createElement(tag);
  if(text!==undefined) element.textContent=text;
  if(cls) element.className=cls;
  return element;
}
export function button(text,action,cls='secondary'){
  const el=node('button',text,cls); el.type='button'; el.addEventListener('click',action); return el;
}
export function message(text='',isError=false){
  const el=$('#mensagem'); el.textContent=text; el.classList.toggle('error',isError);
}
export function bind(form,action){
  form.addEventListener('submit',async e=>{
    e.preventDefault(); const submit=form.querySelector('button[type=submit],button:not([type])');
    if(submit?.disabled) return;
    if(submit) submit.disabled=true;
    message();
    try{await action(Object.fromEntries(new FormData(form)));}
    catch(error){message(error.message,true);}
    finally{if(submit) submit.disabled=false;}
  });
}
export function field(name,label,type='text',value='',required=true){
  const el=node('label',label);
  const input=node(type==='textarea'?'textarea':'input');
  if(type!=='textarea') input.type=type;
  input.name=name; input.value=value??''; input.required=required;
  if(type==='checkbox') input.checked=Boolean(value),input.required=false;
  el.append(input);return el;
}
