import {configurarRotacao} from './rotacao.js?v=20261209-pausas';
import {$,api,session,node,message,bind} from '../api.js';

import {configurarPrazos} from './prazos.js?v=20261208-secretaria';
import {limparCronograma} from './cronograma.js?v=20261208-secretaria';
import {carregarUsuarios,limparUsuarios,configurarTrocaSenha} from './usuarios.js?v=20261208-excluir-usuario';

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
let consultsPatients=false;
let exportsPatients=false;

function reset(){
  selected=null;requestId++;
  result.hidden=true;exportButton.disabled=true;
  rows.replaceChildren();
}

async function list(){
  const code=turma.value,subject=disciplina.value;
  reset();message();
  if(!code)return;
  if(!consultsPatients){
    selected={code,params:new URLSearchParams({turma:code,disciplina:subject})};
    $('#total').textContent='Exportar pacientes';
    result.hidden=false;exportButton.disabled=false;
    return;
  }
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
    result.hidden=false;exportButton.disabled=!exportsPatients;message();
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

const logDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const logRows=$('#log-linhas');
const logStatus=$('#log-status');
const logMore=$('#log-anteriores');
let logCursor=null;
let logActor='';
let logRequest=0;

async function loadLog(append=false){
  const current=++logRequest;
  const filters=new URLSearchParams({responsavel:logActor});
  if(append&&logCursor!==null)filters.set('antes',logCursor);
  if(!append)logRows.replaceChildren();
  logMore.hidden=true;
  logStatus.textContent='Carregando registros…';
  try{
    const entries=await api('/admin/auditoria?'+filters);
    if(current!==logRequest)return;
    for(const entry of entries){
      const row=node('tr');
      const date=new Date(entry.momento.replace(' ','T')+'Z');
      row.append(node('td',logDate.format(date)),node('td',entry.responsavel),
        node('td',entry.operacao.replaceAll('_',' ')),node('td',entry.entidade+' · '+entry.referencia));
      let details=entry.detalhe;
      try {
        details=Object.entries(JSON.parse(entry.detalhe))
          .map(([key,value])=>key.replaceAll('_',' ')+': '+(value===null?'—':typeof value==='object'?JSON.stringify(value):String(value))).join(' · ');
      }catch{}
      row.append(node('td',details||'—'));
      logRows.append(row);
    }
    logCursor=entries.at(-1)?.id??null;
    logMore.hidden=entries.length<200;
    logStatus.textContent=entries.length?'':append?'Fim do histórico.':'Nenhum registro encontrado.';
  }catch(error){
    if(current!==logRequest)return;
    logStatus.textContent=error.message;
    logMore.hidden=!append;
  }
}

const sections={
  pacientes:'Pacientes por turma',
  prazos:'Definir prazos',
  cronograma:'Publicar cronograma',
  rotacao:'Rotação de macas',
  log:'Auditoria',
  usuarios:'Usuários e permissões'
};
function showSection(section){
  logRequest++;
  for(const name of Object.keys(sections)){
    $('#'+name+'-aba').setAttribute('aria-pressed',String(name===section));
    $('#'+name+'-painel').hidden=name!==section;
  }
  $('#sem-acesso-painel').hidden=Boolean(section);
  $('#titulo-area').textContent=sections[section]??'Secretaria';
  message();
  if(section==='log')void loadLog();
  if(section==='usuarios')void carregarUsuarios();
}

for(const name of Object.keys(sections)){
  $('#'+name+'-aba').addEventListener('click',()=>showSection(name));
}
bind($('#log-filtro'),async data=>{logActor=data.responsavel.trim();await loadLog();});
logMore.addEventListener('click',()=>void loadLog(true));

bind($('#login'),async data=>{
  session((await api('/admin/login',{method:'POST',data})).token);
  const profile=await api('/auth/me');
  managesPatients=Boolean(profile.gerencia_pacientes);
  consultsPatients=Boolean(profile.consulta_pacientes);
  exportsPatients=Boolean(profile.exporta_pacientes);
  $('#acoes-coluna').hidden=!managesPatients;
  $('#exportar').hidden=!exportsPatients;
  $('#pacientes-tabela').hidden=!consultsPatients;
  const visibleTabs={
    pacientes:consultsPatients||exportsPatients,
    prazos:profile.gerencia_prazos,
    rotacao:managesPatients&&!profile.somente_teste,
    cronograma:profile.importa_cronograma,
    log:profile.consulta_auditoria,
    usuarios:profile.gerencia_usuarios
  };
  const tabs=Object.keys(visibleTabs).filter(tab=>visibleTabs[tab]);
  for(const [tab,visible] of Object.entries(visibleTabs))$('#'+tab+'-aba').hidden=!visible;
  $('#admin-abas').hidden=tabs.length<=1;
  if(visibleTabs.pacientes||visibleTabs.prazos){
    const groups=await api('/admin/consulta/turmas');
    if(visibleTabs.prazos)configurarPrazos(groups);
    if(visibleTabs.rotacao)configurarRotacao(groups);
    turma.replaceChildren(new Option('Selecione a turma',''),
      ...groups.map(group=>new Option(group.codigo+' · '+group.unidade,group.codigo)));
  }
  if(profile.usuario==='Algor')document.documentElement.dataset.tema='algor';
  $('#acesso').hidden=true;$('#area').hidden=false;$('#login').reset();
  showSection(tabs[0]);
  if(tabs[0]==='pacientes')turma.focus();
  if(tabs[0]==='cronograma')$('#upload input').focus();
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
  if(!exportsPatients||!selection)return;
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

function endSession(){
  delete document.documentElement.dataset.tema;
  session('');reset();turma.replaceChildren();disciplina.disabled=true;disciplina.replaceChildren();
  configurarPrazos();configurarRotacao();limparCronograma();limparUsuarios();
  showSection();logRows.replaceChildren();logStatus.textContent='';logActor='';logCursor=null;$('#log-filtro').reset();
  $('#area').hidden=true;$('#acesso').hidden=false;message();
}

configurarTrocaSenha(()=>{
  endSession();
  message('Senha alterada. Entre novamente com a nova senha.');
});

$('#sair').addEventListener('click',async()=>{
  try{
    await api('/auth/logout',{method:'POST'});
    endSession();
  }catch(error){message(error.message,true);}
});
