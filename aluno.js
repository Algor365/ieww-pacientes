import {$,api,session,node,button,message,bind,field} from './api.js';
const datetime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const calendarDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short'});
const month=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',month:'long',year:'numeric'});
let aulas=[],selected='',student,atendimentos=[],atendimentosRequest=0;
function focusDetails(){
  $('#detalhes').focus({preventScroll:true});
  $('#detalhes').scrollIntoView({block:'start'});
}
function nomeAbreviado(nome){
  const [primeiro,segundo]=(nome??'').trim().normalize().split(/\s+/);
  if(!primeiro)return 'Cadastro de pacientes-modelo';
  return segundo?primeiro+' '+segundo.slice(0,3):primeiro;
}
const root='/aluno/pacientes';
const podeCadastrar=aula=>Boolean(student.pratica||aula.somente_teste&&student.pratica_teste);
const status=a=>a.encerrado?'Prazo encerrado':a.quantidade===2?'2/2 — Completo':a.quantidade===1?'Parcial (1/2)':'Disponível (0/2)';
function renderAtendimentos(){
  const list=$('#atendimentos-perfil');
  const schedule=[...atendimentos].sort((a,b)=>a.dia.localeCompare(b.dia)||a.rotacao.horario.localeCompare(b.rotacao.horario));
  list.replaceChildren(...schedule.map(aula=>{
    const day=aula.dia.split('-').reverse().join('/');
    const [inicio,fim]=aula.rotacao.horario.split('–');
    const item=node('li');
    item.append(node('strong','Aula do dia '+day),
      node('span','Seu horário de atendimento é das '+inicio+' às '+fim+'.'));
    return item;
  }));
  list.hidden=!schedule.length;
}
async function refreshAtendimentos(){
  if(!student)return;
  const current=++atendimentosRequest;
  const items=await api('/aluno/atendimentos');
  if(current!==atendimentosRequest)return;
  atendimentos=items;
  renderAtendimentos();
}
async function refresh(){
  const rows=await api('/aluno/aulas');
  const unique=new Map();
  for(const aula of rows){
    const key=[aula.oferta_id,aula.dia,aula.exige_paciente_modelo].join('/');
    const other=unique.get(key);
    if(!other||(student.pratica_teste&&!student.pratica?Boolean(aula.somente_teste):!aula.somente_teste))unique.set(key,aula);
  }
  aulas=[...unique.values()].sort((a,b)=>a.inicio-b.inicio);
  void refreshAtendimentos().catch(()=>{});
  const cards=$('#aulas');cards.replaceChildren();
  if(!aulas.length)cards.append(node('p','Nenhuma aula no período.'));
  let monthLabel='',grid;
  for(const a of aulas){
    const label=month.format(a.inicio);
    if(label!==monthLabel){
      monthLabel=label;grid=node('div',undefined,'grid');
      cards.append(node('h3',label,'aula-mes'),grid);
    }
    const card=node('article',undefined,'card');
    card.append(node('h4',a.disciplina),node('p',a.turma),node('p',a.horario_definido?datetime.format(a.inicio)+'–'+datetime.format(a.termino).split(' ')[1]+' · '+a.turno:calendarDate.format(a.inicio)+' · Horário a confirmar'));
    if(a.exige_paciente_modelo){
      card.append(node('p','Prazo '+datetime.format(a.prazo)),node('p',status(a),'status'));
      if(a.rotacao)card.append(node('p',a.rotacao.horario));
      if(a.somente_teste)card.append(node('p','Aula de teste · horário provisório'));
      card.append(button(student.escopo==='cadastro'?'Selecionar aula':'Ver cadastros',()=>open(a.id).then(focusDetails).catch(e=>message(e.message,true))));
    }else card.append(node('p','Sem paciente-modelo'));
    grid.append(card);
  }
  if(selected&&aulas.some(a=>a.id===selected))await open(selected);
}
const horariosDependencia=['08:00–10:00','10:00–12:00','13:00–15:00','15:00–17:00'];

function patientFields(label='',record={},dependencia=false){
  const group=node('fieldset');group.append(node('legend',label));
  group.append(field('nome',dependencia?'Nome do paciente da dependência':'Nome completo do paciente','text',record.nome));

  const toggleLabel=node('label','Em dupla','dupla-chave');
  const toggle=node('input');
  toggle.type='checkbox';
  toggle.setAttribute('role','switch');
  toggle.checked=Boolean(record.par_matricula);
  toggleLabel.prepend(toggle);
  const partner=field('par_matricula',dependencia?'Matrícula do acompanhante':'Matrícula do colega','text',record.par_matricula?.replace(/\.0$/,''));
  const number=partner.querySelector('input');
  number.inputMode='numeric';
  number.pattern='[0-9]{8}';
  number.maxLength=8;
  const update=()=>{
    partner.hidden=!toggle.checked;
    number.required=toggle.checked;
    number.disabled=!toggle.checked;
  };
  toggle.addEventListener('change',update);
  update();
  group.append(toggleLabel,partner);
  return group;
}
const entry=group=>{
  const nome=group.querySelector('[name="nome"]').value.trim();
  const partner=group.querySelector('[name="par_matricula"]');
  return {nome,par_matricula:partner.disabled?null:partner.value.trim()};
};
async function open(id){
  const aula=aulas.find(a=>a.id===id);if(!aula?.exige_paciente_modelo)return;
  selected=id;
  const box=$('#detalhes');box.hidden=false;
  const records=student.escopo==='cadastro'?[]:await api(root+'?oferta='+encodeURIComponent(aula.oferta_id));
  if(selected!==id)return;
  const list=node('div',undefined,'rows');
  box.replaceChildren(node('h2',aula.disciplina),node('p',status(aula),'status'),list);
  if(aula.rotacao)box.insertBefore(node('p',aula.rotacao.horario),list);
  const active=aula.quantidade;
  const allowed=!aula.encerrado&&podeCadastrar(aula);
  if(!podeCadastrar(aula))box.append(node('p','Prática clínica não autorizada.'));
  renderPacientes(list,records,refresh);
  if(!records.length&&active===0)list.append(node('p','Nenhum paciente cadastrado.'));
  if(!allowed||active>=2)return;
  const form=node('form');const first=patientFields('Paciente 1');form.append(first);
  let second;
  if(active===0)form.append(button('Adicionar segundo paciente',e=>{
    second=patientFields('Paciente 2');e.currentTarget.replaceWith(second);second.querySelector('input').focus();
  }));
  form.append(node('button','Cadastrar paciente'));
  bind(form,async()=>{
    const result=await api(root,{method:'POST',data:{aula_id:aula.id,pacientes:[first,second].filter(Boolean).map(entry)}});
    await refresh();
    const quantity=result.quantidade??result.pacientes.length;
    const count=aulas.find(a=>a.id===id)?.quantidade??active+quantity;
    message((quantity===1?'Paciente cadastrado.':'Pacientes cadastrados.')+' '+(2-count)+' vaga(s) restante(s).'+(result.possivel_conflito?' Possível conflito para avaliação da secretaria.':''));
  });
  box.append(form);
}
function renderPacientes(list,records,recarregar){
  list.replaceChildren();
  for(const p of records){
    const row=node('article');row.append(node('strong',p.nome),node('p',p.status));
    if(p.dependencia)row.append(node('p',p.disciplina+' · '+p.turma+' · '+p.dia.split('-').reverse().join('/')+
      (p.horario!=null?' · '+horariosDependencia[p.horario]:'')));
    if(p.par_nome)row.append(node('p','Em dupla com '+p.par_nome));
    if(Boolean(student.pratica)&&p.prazo>Date.now()&&p.status==='ativo'){
      const actions=node('div',undefined,'actions');
      for(const [label,verb] of [['Editar','PATCH'],['Substituir','POST']]){
        actions.append(button(label,()=>{
          row.querySelector('form')?.remove();
          const form=node('form');const group=patientFields(label,verb==='PATCH'?p:{par_matricula:p.par_matricula});
          form.append(group,node('button','Salvar'));
          bind(form,async()=>{
            const data=entry(group);
            if(verb==='PATCH')data.manter_identificadores=true;
            const result=await api(root+'/'+p.id,{method:verb,data});
            await recarregar();message(result.possivel_conflito?'Cadastro salvo. Possível conflito para avaliação da secretaria.':'Cadastro salvo.');
          });
          row.append(form);group.querySelector('input').focus();
        }));
      }
      actions.append(button('Cancelar',async e=>{
        if(!confirm('Cancelar este cadastro e liberar a vaga?'))return;
        const control=e.currentTarget; control.disabled=true;
        try{await api(root+'/'+p.id,{method:'DELETE'});await recarregar();message('Cadastro cancelado. Vaga liberada.');}
        catch(error){message(error.message,true);control.disabled=false;}
      }));row.append(actions);
    }
    list.append(row);
  }
}
function cadastroDependencia(){
  const section=node('section',undefined,'panel dependencia-aluno');
  const label=node('label','Dependência','dupla-chave');
  const toggle=node('input');
  toggle.type='checkbox';
  toggle.setAttribute('role','switch');
  label.prepend(toggle);

  const content=node('div');
  content.hidden=true;
  const form=node('form');
  const turma=field('turma','Turma da dependência');
  const input=turma.querySelector('input');
  input.maxLength=64;
  input.autocomplete='off';
  const suggestions=node('ul',undefined,'turma-sugestoes');
  suggestions.hidden=true;
  suggestions.id='turmas-dependencia';
  suggestions.setAttribute('aria-label','Turmas encontradas');
  input.setAttribute('aria-controls',suggestions.id);
  const state=node('p');
  state.setAttribute('aria-live','polite');
  const details=node('div');
  const first=patientFields('Paciente da dependência',{},true);
  const feedback=node('p',undefined,'dependencia-retorno');
  feedback.setAttribute('role','status');
  feedback.setAttribute('aria-atomic','true');
  details.append(first,node('button','Cadastrar paciente em dependência'),feedback);
  const records=node('div',undefined,'rows');
  let request=0,code='',lesson=null;
  function clearSelection(){
    lesson=null;
    details.hidden=true;
    state.textContent='';
    feedback.textContent='';
  }
  clearSelection();
  async function loadLesson(value){
    const current=++request;
    code=value;
    clearSelection();
    state.textContent='Buscando a próxima aula…';
    try{
      const result=await api('/aluno/dependencia/proxima-aula?'+new URLSearchParams({turma:value}));
      if(current!==request)return;
      lesson=result.aula;
      details.hidden=!lesson;
      state.textContent=lesson?lesson.disciplina+' · '+lesson.dia.split('-').reverse().join('/'):
        'Nenhuma aula futura com cadastro de paciente-modelo aberto nesta turma.';
    }catch(error){if(current===request)state.textContent=error.message;}
  }
  const close=buscaTurmas(form,input,suggestions,loadLesson);
  input.addEventListener('input',()=>{request++;code='';clearSelection();});
  const search=()=>{
    if(input.value.trim()){close();void loadLesson(input.value.trim());}
  };
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();
      search();
    }
  });
  async function loadRecords(){
    if(!section.isConnected||!student||student.escopo==='cadastro')return;
    const patients=await api(root+'?dependencia=1');
    if(section.isConnected&&toggle.checked)renderPacientes(records,patients,async()=>{
      await loadRecords();
      await refreshAtendimentos();
    });
  }
  toggle.addEventListener('change',()=>{
    content.hidden=!toggle.checked;
    if(toggle.checked){
      input.focus();
      void loadRecords().catch(error=>message(error.message,true));
    }else{
      request++;code='';form.reset();close();clearSelection();records.replaceChildren();
    }
  });
  section.append(label,content);
  content.append(form,records);
  form.append(turma,suggestions,button('Buscar próxima aula',search),state,details);
  bind(form,async()=>{
    const current=request;
    feedback.textContent='';
    feedback.classList.remove('error');
    if(!lesson||!code)return;
    const selectedLesson=lesson, profile=student;
    try{
      const result=await api(root,{method:'POST',data:{
        aula_id:selectedLesson.id,dependencia:{turma:code},pacientes:[entry(first)]
      }});
      if(student===profile&&result.rotacao){
        atendimentosRequest++;
        atendimentos=[...atendimentos.filter(item=>item.id!==selectedLesson.id),{...selectedLesson,rotacao:result.rotacao}];
        renderAtendimentos();
      }
      if(current===request){
        first.querySelector('[name="nome"]').value='';
        feedback.textContent='Paciente cadastrado com sucesso em dependência.'+
          (result.rotacao?' '+result.rotacao.horario+'.':'');
      }
    }catch(error){
      if(current===request){
        feedback.classList.add('error');
        feedback.textContent=error.message;
      }
      return;
    }
    void loadRecords().catch(error=>message(error.message,true));
  });
  return section;
}

function buscaTurmas(container,turmaInput,turmaSuggestions,onSelect){
  let searchTimer,searchVersion=0;
  function closeSuggestions(){
    clearTimeout(searchTimer);
    searchVersion++;
    turmaSuggestions.hidden=true;
    turmaSuggestions.replaceChildren();
  }
  turmaInput.addEventListener('input',()=>{
    closeSuggestions();
    const term=turmaInput.value.trim();
    if(term.replace(/[^a-z0-9]/gi,'').length<2)return;
    const version=searchVersion;
    searchTimer=setTimeout(async()=>{
      try{
        const matches=await api('/public/turmas?'+new URLSearchParams({q:term}));
        if(version!==searchVersion)return;
        const exact=onSelect&&matches.find(match=>match.codigo.toLowerCase()===term.toLowerCase());
        if(exact){
          turmaInput.value=exact.codigo;
          closeSuggestions();
          onSelect(exact.codigo);
          return;
        }
        for(const match of matches){
          const item=node('li');
          item.append(button(match.codigo,()=>{
            turmaInput.value=match.codigo;
            closeSuggestions();
            turmaInput.focus();
            onSelect?.(match.codigo);
          }));
          turmaSuggestions.append(item);
        }
        if(!matches.length)turmaSuggestions.append(node('li','Nenhuma turma encontrada.'));
        turmaSuggestions.hidden=false;
      }catch{
        if(version!==searchVersion)return;
        turmaSuggestions.append(node('li','Busca indisponível. Digite o código completo.'));
        turmaSuggestions.hidden=false;
      }
    },180);
  });
  container.addEventListener('focusout',event=>{
    if(event.target!==turmaInput&&!turmaSuggestions.contains(event.target))return;
    if(event.relatedTarget!==turmaInput&&!turmaSuggestions.contains(event.relatedTarget))closeSuggestions();
  });
  container.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!turmaSuggestions.hidden){
      closeSuggestions();turmaInput.focus();event.preventDefault();
    }else if(event.key==='ArrowDown'&&event.target===turmaInput&&!turmaSuggestions.hidden){
      turmaSuggestions.querySelector('button')?.focus();event.preventDefault();
    }
  });
  return closeSuggestions;
}
const closeSuggestions=buscaTurmas($('#login'),$('#turma-login'),$('#turmas-sugeridas'));
const invite=new URLSearchParams(location.hash.slice(1));
let accessCode=invite.get('codigo');
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
bind($('#login'),async data=>{
  closeSuggestions();
  const result=await api('/auth/login',{method:'POST',data:accessCode?{...data,codigo:accessCode}:data});
  session(result.token);
  student=await api('/auth/me');
  $('#nome').textContent=nomeAbreviado(student.nome);
  $('#vinculo').textContent=data.matricula.trim()+' · '+student.turma;
  const nota=$('#pratica-nota');
  const dependence=$('#dependencia-aluno');
  dependence.hidden=!student.pratica;
  dependence.replaceChildren(...(student.pratica?[cadastroDependencia()]:[]));
  nota.hidden=Boolean(student.pratica)&&!student.pratica_teste;
  nota.textContent=student.pratica_teste?'Acesso de teste liberado para esta turma.':'Cadastro de pacientes ainda não liberado para esta matrícula. Consulte a secretaria.';
  await refresh();
  $('#acesso').hidden=true;$('#area').hidden=false;
  $('#login').reset();accessCode=null;
  window.scrollTo(0,0);
  $('#nome').focus({preventScroll:true});
  const available=aulas.filter(aula=>aula.exige_paciente_modelo&&podeCadastrar(aula)&&!aula.encerrado&&aula.quantidade<2);
  if(available.length===1){
    await open(available[0].id);
    focusDetails();
  }
});
$('#sair').addEventListener('click',async()=>{
  try{await api('/auth/logout',{method:'POST'});}catch(e){message(e.message,true);return;}
  session('');selected='';student=null;aulas=[];atendimentos=[];atendimentosRequest++;renderAtendimentos();$('#dependencia-aluno').replaceChildren();$('#area').hidden=true;$('#acesso').hidden=false;$('#detalhes').hidden=true;$('#detalhes').replaceChildren();$('#nome').textContent='';$('#vinculo').textContent='';message();
});
