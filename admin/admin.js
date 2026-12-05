import {$,api,session,node,message,bind} from '../api.js';

const turma=$('#turma');
const disciplina=$('#disciplina');
const rows=$('#linhas');
const result=$('#resultado');
const exportButton=$('#exportar');
const patientDialog=$('#paciente-dialog');
const patientName=$('#paciente-dialog-nome');
let pendingAction=null;
let selected=null;
let requestId=0;
let managesPatients=false;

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
      if(managesPatients&&patient.id){
        const actions=node('td');
        const edit=node('button','Editar nome');
        const remove=node('button','Excluir');
        edit.className=remove.className='secondary';
        const buttons=[edit,remove];
        edit.addEventListener('click',()=>openPatientDialog(patient,'PATCH',buttons));
        remove.addEventListener('click',()=>openPatientDialog(patient,'DELETE',buttons));
        remove.classList.add('danger');
        actions.append(edit,' ',remove);row.append(actions);
      }
      rows.append(row);
    }
    result.hidden=false;exportButton.disabled=false;message();
    return true;
  }catch(error){if(current===requestId)message(error.message,true);}
}

function openPatientDialog(patient,method,buttons){
  const rename=method==='PATCH';
  pendingAction={patient,method,buttons};
  $('#paciente-dialog-titulo').textContent=rename?'Editar nome':'Excluir cadastro';
  $('#paciente-dialog-campo').hidden=!rename;
  patientName.required=rename;
  patientName.value=rename?patient.paciente:'';
  const detail=$('#paciente-dialog-detalhe');
  detail.hidden=rename;
  detail.textContent=rename?'':'Excluir o cadastro de '+patient.paciente+'? A vaga será liberada.';
  const confirm=$('#paciente-dialog-confirmar');
  confirm.textContent=rename?'Salvar nome':'Excluir cadastro';
  confirm.classList.toggle('danger',!rename);
  patientDialog.returnValue='';
  patientDialog.showModal();
  (rename?patientName:$('#paciente-dialog-cancelar')).focus();
}

$('#paciente-dialog-cancelar').addEventListener('click',()=>patientDialog.close());
patientDialog.addEventListener('close',()=>{
  const action=pendingAction;
  pendingAction=null;
  if(!action||patientDialog.returnValue!=='confirmar')return;
  const {patient,method,buttons}=action;
  const name=patientName.value.trim();
  if(method==='PATCH'&&name===patient.paciente)return;
  void updatePatient(patient.id,method,method==='PATCH'?{nome:name}:undefined,buttons);
});

async function updatePatient(id,method,data,buttons){
  const current=requestId;
  buttons.forEach(button=>button.disabled=true);
  try{
    await api('/admin/consulta/pacientes/'+id,{method,data});
    if(current!==requestId)return;
    if(await list())message(method==='PATCH'?'Nome atualizado.':'Paciente excluído. Vaga liberada.');
  }catch(error){if(current===requestId)message(error.message,true);}
  finally{buttons.forEach(button=>button.disabled=false);}
}

bind($('#login'),async data=>{
  session((await api('/admin/login',{method:'POST',data})).token);
  const profile=await api('/auth/me');
  managesPatients=Boolean(profile.gerencia_pacientes);
  $('#acoes-coluna').hidden=!managesPatients;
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
