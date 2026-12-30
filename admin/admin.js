import {configurarRotacao,atualizarRotacaoAberta,avisarMudancaDependencia} from './rotacao.js?v=20261229-dias';
import {$,endpoint,api,session,node,message,bind} from '../api.js';

import {configurarPrazos} from './prazos.js?v=20261208-secretaria';
import {limparCronograma} from './cronograma.js?v=20261208-secretaria';
import {carregarUsuarios,limparUsuarios,configurarTrocaSenha} from './usuarios.js?v=20261230-cadastros';

const alerta=$('#estado-banco');
function avisar(texto){
  alerta.hidden=!texto;
  alerta.textContent=texto||'';
}
window.addEventListener('servico-indisponivel',e=>avisar(e.detail||'Serviço indisponível.'));
async function diagnostico(){
  try{
    const resposta=await fetch(endpoint+'/health',{cache:'no-store',signal:AbortSignal.timeout(8000)});
    const dados=await resposta.json();
    avisar(resposta.ok&&dados.banco==='conectado'?'':dados.erro||'Banco indisponível.');
  }catch{avisar('Não foi possível verificar o banco. Confira a conexão e recarregue a página.');}
}
void diagnostico();
const medidas=$('#medidas');
const ocorrencias=$('#ocorrencias');
let monitor;
async function consumo(){
  const current=generation;
  const control=$('#consultar-consumo');
  if(control.disabled||$('#consumo').hidden)return;
  control.disabled=true;
  try{
    const dados=await api('/admin/consumo');
    if(current!==generation)return;
    medidas.replaceChildren();
    if(!dados||new Date(dados.instante).toISOString().slice(0,10)!==new Date().toISOString().slice(0,10)){
      medidas.textContent='Sem coleta para o dia atual.';return;
    }
    const antigo=Date.now()-dados.instante>30*60000;
    for(const [nome,n,limite] of [['Leituras',dados.leitura,5000000],['Gravações',dados.escrita,100000]]){
      const pct=n*100/limite;
      const faixa=[100,95,85,70].find(v=>pct>=v);
      const msg=faixa===100?'Limite atingido · ':faixa?'Alerta de '+faixa+'% · ':'';
      const linha=node('div',msg+nome+' '+n.toLocaleString('pt-BR')+' de '+limite.toLocaleString('pt-BR')+' ('+pct.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%)');
      if(faixa)linha.className='aviso-cota';
      const barra=node('meter');barra.max=limite;barra.value=n;barra.setAttribute('aria-label',nome);
      linha.append(barra);medidas.append(linha);
    }
    medidas.append(node('small',(antigo?'Coleta atrasada · ':'')+'Última coleta às '+new Date(dados.instante).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · Renovação às 21h de Brasília.'));
  }catch(error){if(current===generation)medidas.textContent=error.message;}
  finally{control.disabled=false;}
}
$('#consultar-consumo').onclick=()=>{void diagnostico();void consumo();};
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
let exportsPatients=false,exportsProvas=false,gerenciaDependencias=false;

const refresh=$('#atualizar-pacientes');
const feedback=$('#retorno-atualizacao');
const stamp=(key,time)=>{
  $('#hora-'+key).textContent=time?'Atualizado em '+new Date(time).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem atualização manual';
};
let generation=0,feedbackTimer;
function setGroups(groups){
  const code=turma.value;
  turma.replaceChildren(new Option('Selecione a turma',''),
    ...groups.map(group=>new Option(group.codigo+' · '+group.unidade,group.codigo)));
  if(groups.some(group=>group.codigo===code))turma.value=code;
}
async function setupUpdates(profile){
  const canSync=profile.sincroniza_alunos||profile.atualiza_cronograma;
  $('#grupo-alunos').hidden=!profile.sincroniza_alunos;
  $('#grupo-cronograma').hidden=!profile.atualiza_cronograma;
  if(!canSync)return;
  try{
    const last=await api('/admin/atualizacoes');
    for(const key of ['alunos','cronograma'])stamp(key,last[key]);
  }catch{feedback.textContent='Horários das sincronizações indisponíveis.';}
}
refresh.addEventListener('click',()=>void list());
for(const key of ['alunos','cronograma']){
  const control=$('#atualizar-'+key);
  control.addEventListener('click',async()=>{
    clearTimeout(feedbackTimer);
    if(key==='cronograma')ocorrencias.hidden=true;
    const current=generation;
    const controls=[$('#atualizar-alunos'),$('#atualizar-cronograma')];
    for(const button of controls)button.disabled=true;
    $('#progresso-'+key).hidden=false;
    feedback.textContent=key==='alunos'?'Lendo a planilha de alunos…':'Buscando o cronograma no GitHub…';
    try{
      const data=await api('/admin/atualizacoes/'+key,{method:'POST'});
      if(current!==generation)return;
      stamp(key,data.atualizado_em);
      const resumo=key==='alunos'
        ?`Novos alunos: ${data.alunos}. Novos vínculos: ${data.vinculos}. Alunos reativados: ${data.ativados}.`
        :`Aulas publicadas: ${data.publicadas}. Reagendadas: ${data.reagendadas}. Pendências: ${data.pendencias}. Conflitos: ${data.conflitos}.`;
      feedback.textContent=resumo;
      if(key==='cronograma'){
        const itens=data.detalhes||[];
        ocorrencias.hidden=!itens.length;
        ocorrencias.open=!!itens.length;
        ocorrencias.querySelector('ul').replaceChildren(...itens.map(item=>node('li',
          [item.linha?'Linha '+item.linha:'',item.turma,item.disciplina,item.dia,item.motivo].filter(Boolean).join(' · '))));
      }
      if(key==='alunos'&&consultsPatients){
        try{
          const groups=await api('/admin/consulta/turmas');
          if(current===generation)setGroups(groups);
        }catch{if(current===generation)feedback.textContent+=' Entre novamente para recarregar as turmas.';}
      }
      if(current===generation&&consultsPatients&&turma.value&&!disciplina.disabled)await list();
      if(current===generation&&feedback.textContent===resumo&&!data.conflitos&&!data.pendencias){
        feedbackTimer=setTimeout(()=>{feedback.textContent='';},4000);
      }
    }catch(error){if(current===generation)feedback.textContent=error.message;}
    finally{
      if(current===generation){
        $('#progresso-'+key).hidden=true;
        for(const button of controls)button.disabled=false;
      }
    }
  });
}

function reset(){
  selected=null;requestId++;
  refresh.disabled=true;
  $('#progresso-pacientes').hidden=true;
  $('#hora-pacientes').textContent=turma.value?'Consulta pendente':'Selecione uma turma';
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
  $('#progresso-pacientes').hidden=false;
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
    stamp('pacientes',Date.now());
    result.hidden=false;exportButton.disabled=!exportsPatients;message();
    return true;
  }catch(error){if(current===requestId){$('#hora-pacientes').textContent='Consulta não concluída';message(error.message,true);}}
  finally{
    if(current===requestId){
      refresh.disabled=false;
      $('#progresso-pacientes').hidden=true;
    }
  }
}

function openPatientDialog(patient,method,buttons){
  const rename=method==='PATCH';
  pendingAction={patient,method,buttons};
  $('#paciente-dialog-titulo').textContent=rename?'Editar nome':'Excluir cadastro';
  $('#paciente-dialog-campo').hidden=!rename;
  patientName.required=rename;
  patientName.value=rename?patient.paciente.trim().split(/\s+/,1)[0]:'';
  const detail=$('#paciente-dialog-detalhe');
  detail.hidden=rename;
  detail.textContent=rename?'':'Excluir o cadastro de '+patient.paciente+'? Se houver dependência, a maca continua reservada até cancelar a liberação.';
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
  const name=patientName.value.trim().split(/\s+/,1)[0];
  if(method==='PATCH'&&name===patient.paciente)return;
  void updatePatient(patient.id,method,method==='PATCH'?{nome:name}:undefined,buttons);
});

async function updatePatient(id,method,data,buttons){
  const current=requestId;
  buttons.forEach(button=>button.disabled=true);
  try{
    await api('/admin/consulta/pacientes/'+id,{method,data});
    if(current!==requestId)return;
    if(await list())message(method==='PATCH'?'Nome atualizado.':'Paciente excluído. Para liberar uma maca de dependência, cancele a liberação em Dependências.');
  }catch(error){if(current===requestId){$('#hora-pacientes').textContent='Consulta não concluída';message(error.message,true);}}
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

const cadastroTurma=$('#cadastro-turma');
const cadastroAluno=$('#cadastro-aluno');
const cadastroStatus=$('#cadastro-status');
let cadastroVersao=0;
function limparCadastro(){
  cadastroVersao++;
  cadastroAluno.hidden=true;
  cadastroAluno.reset();
  cadastroStatus.textContent='';
}
cadastroTurma.elements.turma.addEventListener('input',()=>{limparCadastro();message();});
bind(cadastroTurma,async data=>{
  const versao=++cadastroVersao;
  const {codigo,criada}=await api('/admin/cadastros/turma',{method:'POST',data});
  if(versao!==cadastroVersao)return;
  cadastroTurma.elements.turma.value=codigo;
  cadastroStatus.textContent='Turma '+codigo+(criada?' criada.':' encontrada.');
  cadastroAluno.hidden=false;
  cadastroAluno.elements.matricula.focus();
});
bind(cadastroAluno,async data=>{
  const versao=cadastroVersao;
  const turma=cadastroTurma.elements.turma.value;
  const {matricula}=await api('/admin/cadastros/aluno',{method:'POST',data:{...data,turma}});
  if(versao!==cadastroVersao)return;
  cadastroAluno.reset();
  cadastroStatus.textContent='Matrícula '+matricula+' cadastrada na turma '+turma+'.';
  cadastroAluno.elements.matricula.focus();
});

const sections={
  pacientes:'Pacientes por turma',
  prazos:'Definir prazos',
  cronograma:'Publicar cronograma',
  cadastros:'Cadastros',
  dependencias:'Dependências',
  provas:'Liberação de Provas',
  rotacao:'Rotação de macas',
  log:'Auditoria',
  usuarios:'Usuários e permissões'
};
function showSection(section){
  logRequest++;
  $('#grupo-pacientes').hidden=section!=='pacientes'||!consultsPatients;
  $('#atualizacoes').hidden=!$('.atalhos > div:not([hidden])');
  for(const name of Object.keys(sections)){
    $('#'+name+'-aba').setAttribute('aria-pressed',String(name===section));
    $('#'+name+'-painel').hidden=name!==section;
  }
  $('#sem-acesso-painel').hidden=Boolean(section)||!$('#atualizacoes').hidden;
  $('#titulo-area').textContent=sections[section]??'Secretaria';
  message();
  if(section==='rotacao')atualizarRotacaoAberta();
  if(section==='dependencias'&&depAluno?.liberacoes.some(l=>l.reservada)&&!depEditando&&!depTurma.value)
    void carregarDependencias(depAluno.matricula).catch(error=>message(error.message,true));
  if(section==='provas')void carregarProvas();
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
  exportsProvas=Boolean(profile.exporta_provas);
  gerenciaDependencias=Boolean(profile.gerencia_dependencias);
  $('#provas-acoes').hidden=!gerenciaDependencias;
  $('#acoes-coluna').hidden=!managesPatients;
  $('#exportar').hidden=!exportsPatients;
  $('#pacientes-tabela').hidden=!consultsPatients;
  const visibleTabs={
    pacientes:consultsPatients||exportsPatients,
    prazos:profile.gerencia_prazos,
    cadastros:profile.cadastra_alunos,
    dependencias:profile.gerencia_dependencias,
    provas:profile.consulta_provas,
    rotacao:profile.gerencia_rotacao,
    cronograma:profile.importa_cronograma,
    log:profile.consulta_auditoria,
    usuarios:profile.gerencia_usuarios
  };
  const tabs=Object.keys(visibleTabs).filter(tab=>visibleTabs[tab]);
  for(const [tab,visible] of Object.entries(visibleTabs))$('#'+tab+'-aba').hidden=!visible;
  $('#admin-abas').hidden=tabs.length<=1;
  if(visibleTabs.pacientes||visibleTabs.prazos||visibleTabs.dependencias||visibleTabs.rotacao){
    const groups=await api('/admin/consulta/turmas');
    if(visibleTabs.prazos)configurarPrazos(groups);
    if(visibleTabs.rotacao)configurarRotacao(groups);
    setGroups(groups);
  }
  await setupUpdates(profile);
  avisar('');
  $('#consumo').hidden=profile.somente_teste||!(profile.sincroniza_alunos||profile.atualiza_cronograma||profile.gerencia_usuarios);
  if(!$('#consumo').hidden){
    void consumo();
    monitor=setInterval(()=>{if(!document.hidden)void consumo();},900000);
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
  generation++;
  clearInterval(monitor);
  $('#consumo').hidden=true;medidas.replaceChildren();
  ocorrencias.hidden=true;ocorrencias.querySelector('ul').replaceChildren();
  clearTimeout(feedbackTimer);
  feedback.textContent='';
  for(const key of ['alunos','cronograma']){
    $('#atualizar-'+key).disabled=false;
    $('#progresso-'+key).hidden=true;
    $('#hora-'+key).textContent='';
  }
  delete document.documentElement.dataset.tema;
  session('');reset();turma.replaceChildren();disciplina.disabled=true;disciplina.replaceChildren();
  cadastroTurma.reset();limparCadastro();
  depBusca.reset();limparDependencias();
  limparProvas();aulasProvas=[];provaDisc.replaceChildren();provaAno.replaceChildren();provaMes.replaceChildren();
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

const provaDisc=$('#provas-disciplina'),provaExcel=$('#provas-excel');
const provaAno=$('#provas-ano'),provaMes=$('#provas-mes');
const mesesProvas=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const provaMat=$('#provas-matricula');
const provaTotal=$('#provas-total'),provaLinhas=$('#provas-linhas');
let aulasProvas=[],versaoProvas=0;
function limparProvas(){
  versaoProvas++;
  provaLinhas.replaceChildren();
  provaMat.disabled=true;
  $('#provas-tabela').hidden=provaExcel.hidden=true;
  provaExcel.disabled=false;
  provaTotal.textContent='';
}
async function carregarProvas(){
  limparProvas();
  const versao=versaoProvas;
  aulasProvas=[];
  provaMat.value='';
  provaDisc.disabled=true;
  provaDisc.replaceChildren(new Option('Selecione a disciplina',''));
  reiniciarPeriodo();
  provaTotal.textContent='Consultando aulas…';
  try{
    const aulas=await api('/admin/provas');
    if(versao!==versaoProvas)return;
    aulasProvas=aulas;
    for(const [id,nome] of new Map(aulas.map(a=>[a.id,a.nome])))provaDisc.add(new Option(nome,id));
    provaDisc.disabled=!aulas.length;
    provaTotal.textContent=aulas.length?'Selecione a disciplina, o ano e o mês.':'Nenhuma aula encerrada no cronograma.';
  }catch(e){if(versao===versaoProvas)provaTotal.textContent=e.message;}
}
function reiniciarPeriodo(){
  provaAno.replaceChildren(new Option('Selecione o ano',''));
  provaMes.replaceChildren(new Option('Selecione o mês',''));
  provaAno.disabled=provaMes.disabled=true;
}
const diasProvas=()=>aulasProvas.filter(a=>a.id===provaDisc.value).map(a=>a.dia);
provaDisc.onchange=()=>{
  limparProvas();
  reiniciarPeriodo();
  const anos=new Set(diasProvas().map(d=>d==='teste'?d:d.slice(0,4)));
  for(const ano of anos)provaAno.add(new Option(ano==='teste'?'Sem data':ano,ano));
  const teste=anos.size===1&&anos.has('teste');
  provaAno.disabled=!anos.size||teste;
  if(teste){provaAno.value='teste';provaAno.onchange();}
};
provaAno.onchange=()=>{
  limparProvas();
  const teste=provaAno.value==='teste';
  provaMes.replaceChildren(new Option(teste?'Sem data':'Selecione o mês',''));
  provaMes.disabled=!provaAno.value||teste;
  if(teste){void provaMes.onchange();return;}
  const meses=diasProvas().filter(d=>d.startsWith(provaAno.value+'-')).map(d=>d.slice(0,7));
  for(const mes of new Set(meses))provaMes.add(new Option(mesesProvas[Number(mes.slice(5))-1],mes));
};
const filtroProvas=()=>new URLSearchParams({disciplina:provaDisc.value,...(provaAno.value==='teste'?{dia:'teste'}:{mes:provaMes.value})});
function filtrarMatricula(){
  const termo=provaMat.value.trim().toUpperCase();
  let total=0,turmaAtual,dependencias;
  for(const linha of provaLinhas.rows){
    if(linha.cells[0].tagName==='TH'){
      linha.hidden=true;
      if(linha.className==='turma'){turmaAtual=linha;dependencias=null;}
      else dependencias=linha;
      continue;
    }
    linha.hidden=!linha.cells[0].textContent.toUpperCase().includes(termo);
    if(!linha.hidden){
      total++;
      turmaAtual.hidden=false;
      if(dependencias)dependencias.hidden=false;
    }
  }
  $('#provas-tabela').hidden=!total;
  provaTotal.textContent=!total?'Matrícula não encontrada nesta lista.':total===1?'1 registro':total+' registros';
}
provaMat.oninput=filtrarMatricula;
function acaoDependencia(aluno,aula,teste){
  const data=teste?'Sem data':depData(aula);
  const apagar=node('button',aluno.aulas.length===1?'Apagar dependência':'Apagar · '+data,'secondary');
  apagar.type='button';
  apagar.onclick=async()=>{
    const resumo=aluno.nome+' ('+aluno.matricula+') · '+aluno.disciplina+' · '+aluno.destino+' · '+data;
    if(!confirm('Apagar a dependência de '+resumo+'? O aluno perderá a permissão de enviar paciente-modelo para esta aula.'))return;
    const versao=versaoProvas;
    apagar.disabled=true;
    try{
      await api(depUrl(aluno.matricula),{method:'DELETE',data:{anterior:aula.aula_id,inicioAnterior:aula.inicio}});
      avisarMudancaDependencia();
      if(versao===versaoProvas){
        message('Dependência apagada. '+resumo);
        await provaMes.onchange();
      }
    }catch(e){
      if(versao===versaoProvas)provaTotal.textContent=e.message;
      apagar.disabled=false;
    }
  };
  return apagar;
}
provaMes.onchange=async()=>{
  limparProvas();
  const teste=provaAno.value==='teste';
  if(!teste&&!provaMes.value)return;
  const versao=versaoProvas;
  provaTotal.textContent='Consultando alunos…';
  try{
    const alunos=await api('/admin/provas?acoes=1&'+filtroProvas());
    if(versao!==versaoProvas)return;
    function faixa(texto,classe){
      const tr=node('tr',undefined,classe),th=node('th',texto);
      th.colSpan=5;
      tr.append(th);
      provaLinhas.append(tr);
    }
    let turmaAtual='',dependencias=false;
    for(const aluno of alunos){
      if(turmaAtual!==aluno.destino){
        turmaAtual=aluno.destino;
        faixa('Turma '+turmaAtual,'turma');
        dependencias=false;
      }
      if(!aluno.regular&&!dependencias){
        faixa('Dependências','dependencias');
        dependencias=true;
      }
      const tr=node('tr');
      tr.dataset[aluno.regular?'regular':'dep']='';
      for(const valor of [aluno.matricula,aluno.nome,aluno.origem??'Não informada',aluno.destino])tr.append(node('td',valor));
      const acoes=node('td');
      acoes.hidden=!gerenciaDependencias;
      for(const aula of aluno.aulas??[])acoes.append(acaoDependencia(aluno,aula,teste));
      tr.append(acoes);
      provaLinhas.append(tr);
    }
    if(alunos.length){
      provaMat.disabled=false;
      filtrarMatricula();
    }else{
      provaMat.value='';
      provaTotal.textContent=teste?'Nenhum aluno de teste.':'Nenhum aluno para esta disciplina neste mês.';
    }
    provaExcel.hidden=!exportsProvas||(!alunos.length&&!teste);
  }catch(e){if(versao===versaoProvas)provaTotal.textContent=e.message;}
};
provaExcel.onclick=async()=>{
  const versao=versaoProvas;
  provaExcel.disabled=true;
  try{
    const file=await api('/admin/provas.xlsx?'+filtroProvas(),{raw:true});
    if(versao!==versaoProvas)return;
    const link=node('a');link.href=URL.createObjectURL(file);
    link.download='liberacao-provas-'+(provaMes.value||'teste')+'.xlsx';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);
  }catch(e){if(versao===versaoProvas)message(e.message,true);}
  finally{if(versao===versaoProvas)provaExcel.disabled=false;}
};

const depBusca=$('#dep-busca'),depFicha=$('#dep-ficha'),depTurma=$('#dep-turma'),depAula=$('#dep-aula');
const depSalvar=$('#dep-salvar'),depInfo=$('#dep-info'),depVoltar=$('#dep-voltar');
let depAluno,depEditando,depVersao=0;
const depUrl=mat=>'/admin/dependencias?'+new URLSearchParams({matricula:mat});
const depData=a=>a.dia==='teste'?'Sem data':a.dia.split('-').reverse().join('/')+' · '+new Date(a.inicio).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
function limparDependencias(){
  depVersao++;
  depAluno=null;
  depFicha.hidden=true;
  $('#dep-lista').replaceChildren();
  $('#dep-historico').replaceChildren();
  $('#dep-historico-tabela').hidden=$('#dep-vinculos').hidden=true;
  $('#dep-resumo').textContent=$('#dep-vinculos').textContent='';
  $('#dep-aluno').textContent=$('#dep-origem').textContent='';
  editarDependencia(null);
}
function editarDependencia(item){
  depEditando=item;
  depVoltar.hidden=!item;
  depSalvar.textContent=item?'Salvar alteração':'Liberar dependência';
  depSalvar.disabled=depAula.disabled=true;
  depAula.replaceChildren(new Option('Selecione a turma',''));
  depTurma.value='';
  depInfo.textContent=item?'Alterando '+item.disciplina+' · '+item.codigo+' · '+depData(item):'A liberação vale para uma aula. A primeira maca livre da escala é reservada ao liberar a dependência.';
}
depVoltar.onclick=()=>editarDependencia(null);
depBusca.oninput=limparDependencias;
depTurma.onchange=async()=>{
  const codigo=depTurma.value,versao=++depVersao;
  depSalvar.disabled=depAula.disabled=true;
  depAula.replaceChildren(new Option(codigo?'Carregando…':'Selecione a turma',''));
  if(!codigo)return;
  try{
    const items=await api('/admin/dependencias?'+new URLSearchParams({turma:codigo}));
    if(versao!==depVersao||codigo!==depTurma.value)return;
    const livres=items.filter(a=>!depAluno.liberacoes.some(l=>l.aula_id===a.id&&l.aberta));
    depAula.replaceChildren(new Option(livres.length?'Selecione a aula':'Nenhuma aula aberta para liberar',''),
      ...livres.map(a=>new Option(a.disciplina+' · '+depData(a),a.id)));
    livres.forEach((a,i)=>depAula.options[i+1].dataset.inicio=a.inicio);
    depAula.disabled=!livres.length;
  }catch(error){message(error.message,true);}
};
depAula.onchange=()=>depSalvar.disabled=!depAula.value;
function mostrarHistorico(aluno){
  const historico=aluno.liberacoes.filter(item=>item.encerrada);
  $('#dep-resumo').textContent=historico.length
    ?'Aulas encerradas com liberação registrada. A presença não foi confirmada pelo sistema.'
    :'Nenhuma dependência registrada em aula encerrada.';
  $('#dep-historico-tabela').hidden=!historico.length;
  for(const item of historico){
    const linha=node('tr');
    for(const valor of [item.disciplina,item.codigo,item.dia.split('-').reverse().join('/')])linha.append(node('td',valor));
    $('#dep-historico').append(linha);
  }
  if(aluno.turmasDependencia?.length){
    const vinculos=$('#dep-vinculos');
    vinculos.textContent='Turmas de dependência na planilha: '+aluno.turmasDependencia.join(', ')+'. O vínculo com a turma, por si só, não identifica a disciplina nem a data da aula.';
    for(const codigo of aluno.turmasDependencia){
      if(aluno.liberacoes.some(l=>l.codigo===codigo))continue;
      const remover=node('button','Remover vínculo · '+codigo,'secondary danger');
      remover.onclick=()=>removerDependencia(aluno,{codigo},remover);
      vinculos.append(' ',remover);
    }
    vinculos.hidden=false;
  }
}
async function carregarDependencias(mat){
  limparDependencias();
  const versao=depVersao;
  const aluno=await api(depUrl(mat));
  if(versao!==depVersao)return;
  depAluno=aluno;
  mostrarHistorico(aluno);
  $('#dep-aluno').textContent=aluno.nome+' · '+aluno.matricula.replace(/\.0$/,'');
  $('#dep-origem').textContent='Turma de origem: '+(aluno.origens.join(', ')||'Sem turma regular');
  depTurma.replaceChildren(...Array.from(turma.options).filter(o=>!aluno.origens.includes(o.value)).map(o=>new Option(o.text,o.value)));
  const lista=$('#dep-lista');
  if(!aluno.liberacoes.length)lista.append(node('p','Nenhuma dependência liberada.'));
  for(const item of aluno.liberacoes){
    const row=node('div',undefined,'actions');
    row.append(node('span',item.codigo+' · '+item.disciplina+' · '+depData(item)+' · '+(item.aberta?'Liberada':'Encerrada ou indisponível')));
    if(item.maca!=null)row.append(node('strong','Maca '+item.maca+' · '+['08:00–10:00','10:00–12:00','13:00–15:00','15:00–17:00'][item.horario]));
    else if(item.aberta)row.append(node('strong','Sem maca reservada. Confira a escala e as vagas da aula.'));
    if(item.pacientes){
      row.append(node('strong',item.pacientes===1?'1 paciente-modelo ativo.':item.pacientes+' pacientes-modelo ativos.'));
    }else{
      const editar=node('button','Alterar','secondary');
      editar.onclick=()=>{editarDependencia(item);depTurma.focus();};
      row.append(editar);
    }
    if(!item.pacientes||managesPatients){
      const remover=node('button','Remover','secondary danger');
      remover.onclick=()=>removerDependencia(aluno,item,remover);
      row.append(remover);
    }else row.append(node('span','A remoção exige permissão para excluir pacientes.'));
    lista.append(row);
  }
  depFicha.hidden=false;
}
async function removerDependencia(aluno,item,botao){
  if(depAluno!==aluno)return;
  const identificacao=aluno.nome+' ('+aluno.matricula+') · '+item.codigo;
  let aviso='Remover o vínculo de dependência de '+identificacao+'?';
  if(item.aula_id){
    aviso='Remover a dependência de '+identificacao+' · '+item.disciplina+' · '+depData(item)+'?';
    if(item.pacientes)aviso+=item.pacientes===1?' O cadastro do paciente-modelo desta aula também será excluído.':' Os dois cadastros de pacientes-modelo desta aula também serão excluídos.';
    if(item.maca!=null)aviso+=' A maca '+item.maca+' ficará livre.';
  }
  if(!confirm(aviso))return;
  botao.disabled=true;
  try{await salvarDependencia('DELETE',item);}catch(error){message(error.message,true);}
  finally{botao.disabled=false;}
}
async function salvarDependencia(method,item){
  const aluno=depAluno;
  const data=item?{anterior:item.aula_id,inicioAnterior:item.inicio}:{};
  if(method==='DELETE')Object.assign(data,{remover:true,turma:item.codigo,pacientes:item.pacientes,somenteVinculo:!item.aula_id});
  if(method!=='DELETE')Object.assign(data,{turma:depTurma.value,aula_id:depAula.value,inicio:Number(depAula.selectedOptions[0].dataset.inicio)});
  await api(depUrl(aluno.matricula),{method,data});
  if(method==="DELETE"&&item.pacientes&&turma.value===item.codigo)await list();
  avisarMudancaDependencia();
  if(depAluno!==aluno)return;
  await carregarDependencias(aluno.matricula);
  message(method==='DELETE'?(item.aula_id?'Liberação cancelada.':'Vínculo removido.'):item?'Liberação alterada.':'Dependência liberada.');
}
bind(depBusca,data=>carregarDependencias(data.matricula.trim()));
bind($('#dep-form'),async()=>{
  if(!depAluno||!depAula.value)return;
  await salvarDependencia(depEditando?'PATCH':'POST',depEditando);
  depSalvar.disabled=!depAula.value;
});
