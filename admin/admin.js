import {$,api,session,node,message,bind} from '../api.js';

const turma=$('#turma');
const rows=$('#linhas');
const result=$('#resultado');
const exportButton=$('#exportar');
let selected='';
let requestId=0;

function reset(){
  selected='';requestId++;
  result.hidden=true;exportButton.disabled=true;
  rows.replaceChildren();
}

async function list(){
  const code=turma.value;
  reset();message();
  if(!code)return;
  const current=requestId;
  message('Carregando pacientes…');
  try{
    const patients=await api('/admin/consulta/pacientes?'+new URLSearchParams({turma:code}));
    if(current!==requestId)return;
    selected=code;
    $('#total').textContent=patients.length===1?'1 paciente cadastrado':patients.length+' pacientes cadastrados';
    for(const patient of patients){
      const row=node('tr');
      row.append(node('td',patient.paciente),node('td',patient.disciplina),node('td',patient.data.split('-').reverse().join('/')));
      rows.append(row);
    }
    result.hidden=false;exportButton.disabled=false;message();
  }catch(error){if(current===requestId)message(error.message,true);}
}

bind($('#login'),async data=>{
  session((await api('/admin/login',{method:'POST',data})).token);
  const turmas=await api('/admin/consulta/turmas');
  const placeholder=node('option','Selecione a turma');placeholder.value='';
  turma.replaceChildren(placeholder);
  for(const group of turmas){
    const option=node('option',group.codigo+' · '+group.unidade);
    option.value=group.codigo;turma.append(option);
  }
  $('#acesso').hidden=true;$('#area').hidden=false;$('#login').reset();turma.focus();
});

turma.addEventListener('change',list);
exportButton.addEventListener('click',async()=>{
  const code=selected;
  if(!code)return;
  exportButton.disabled=true;
  try{
    const file=await api('/admin/consulta/pacientes.xlsx?'+new URLSearchParams({turma:code}),{raw:true});
    const link=node('a');link.href=URL.createObjectURL(file);
    link.download='pacientes-modelo-'+code.replace(/[^A-Za-z0-9_-]+/g,'-')+'.xlsx';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);
  }catch(error){message(error.message,true);}
  finally{if(selected===code)exportButton.disabled=false;}
});

$('#sair').addEventListener('click',async()=>{
  try{
    await api('/auth/logout',{method:'POST'});
    session('');reset();turma.replaceChildren();
    $('#area').hidden=true;$('#acesso').hidden=false;message();
  }catch(error){message(error.message,true);}
});
