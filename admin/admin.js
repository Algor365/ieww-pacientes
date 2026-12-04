import {$,api,session,node,message,bind} from '../api.js';

const turma=$('#turma');
const disciplina=$('#disciplina');
const rows=$('#linhas');
const result=$('#resultado');
const exportButton=$('#exportar');
let selected=null;
let requestId=0;

function reset(){
  selected=null;requestId++;
  result.hidden=true;exportButton.disabled=true;
  rows.replaceChildren();
}

async function list(){
  const code=turma.value,subject=disciplina.value;
  reset();message();
  if(!code)return;
  const current=requestId;
  message('Carregando pacientes…');
  try{
    const params=new URLSearchParams({turma:code,disciplina:subject});
    const patients=await api('/admin/consulta/pacientes?'+params);
    if(current!==requestId)return;
    selected={code,params};
    $('#total').textContent=patients.length===1?'1 paciente cadastrado':patients.length+' pacientes cadastrados';
    for(const patient of patients){
      const row=node('tr');
      row.append(node('td',patient.paciente),node('td',patient.aluno),node('td',patient.disciplina),node('td',patient.data.split('-').reverse().join('/')));
      rows.append(row);
    }
    result.hidden=false;exportButton.disabled=false;message();
  }catch(error){if(current===requestId)message(error.message,true);}
}

bind($('#login'),async data=>{
  session((await api('/admin/login',{method:'POST',data})).token);
  const profile=await api('/auth/me');
  $('#modo-teste').hidden=!profile.somente_teste;
  $('#prazos-link').hidden=!profile.gerencia_prazos;
  const turmas=await api('/admin/consulta/turmas');
  const placeholder=node('option','Selecione a turma');placeholder.value='';
  turma.replaceChildren(placeholder);
  for(const group of turmas){
    const option=node('option',group.codigo+' · '+group.unidade);
    option.value=group.codigo;turma.append(option);
  }
  $('#acesso').hidden=true;$('#area').hidden=false;$('#login').reset();turma.focus();
});

turma.addEventListener('change',async()=>{
  const code=turma.value;
  reset();message();
  disciplina.disabled=true;disciplina.replaceChildren();
  if(!code)return;
  const current=requestId;
  message('Carregando disciplinas…');
  try{
    const subjects=await api('/admin/consulta/disciplinas?'+new URLSearchParams({turma:code}));
    if(current!==requestId)return;
    const all=node('option','Todas as disciplinas');all.value='';
    disciplina.replaceChildren(all,...subjects.map(item=>{
      const option=node('option',item.nome);option.value=item.id;return option;
    }));
    disciplina.disabled=false;
    await list();
  }catch(error){if(current===requestId)message(error.message,true);}
});
disciplina.addEventListener('change',list);
exportButton.addEventListener('click',async()=>{
  const selection=selected;
  if(!selection)return;
  const {code,params}=selection;
  exportButton.disabled=true;
  try{
    const file=await api('/admin/consulta/pacientes.xlsx?'+params,{raw:true});
    const link=node('a');link.href=URL.createObjectURL(file);
    link.download='pacientes-modelo-'+code.replace(/[^A-Za-z0-9_-]+/g,'-')+'.xlsx';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);
  }catch(error){message(error.message,true);}
  finally{if(selected===selection)exportButton.disabled=false;}
});

$('#sair').addEventListener('click',async()=>{
  try{
    await api('/auth/logout',{method:'POST'});
    session('');reset();turma.replaceChildren();disciplina.disabled=true;disciplina.replaceChildren();
    $('#area').hidden=true;$('#acesso').hidden=false;message();
  }catch(error){message(error.message,true);}
});
