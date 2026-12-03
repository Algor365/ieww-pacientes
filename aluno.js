import {$,api,session,node,button,message,bind,field} from './api.js';
const datetime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
let aulas=[],selected='',student;
const root='/aluno/pacientes';
const status=a=>a.encerrado?'Prazo encerrado':a.quantidade===2?'2/2 — Completo':a.quantidade===1?'Parcial (1/2)':'Disponível (0/2)';
async function refresh(){
  aulas=await api('/aluno/aulas');
  const cards=$('#aulas');cards.replaceChildren();
  if(!aulas.length)cards.append(node('p','Nenhuma aula prática no período.'));
  for(const a of aulas){
    const card=node('article',undefined,'card');
    card.append(node('h3',a.disciplina),node('p',a.turma),node('p',datetime.format(a.inicio)+'–'+datetime.format(a.termino).split(' ')[1]+' · '+a.turno),
      node('p','Prazo '+datetime.format(a.prazo)),node('p',status(a),'status'),
      button('Ver cadastros',()=>open(a.id).catch(e=>message(e.message,true))));
    cards.append(card);
  }
  if(selected&&aulas.some(a=>a.id===selected))await open(selected);
}
function patientFields(label='',record={}){
  const group=node('fieldset');group.append(node('legend',label));
  group.append(field('nome','Nome completo','text',record.nome),
    field('telefone','WhatsApp com DDD','tel',record.telefone),field('cpf','CPF','text','',false),
    field('nascimento','Data de nascimento','date','',false));
  return group;
}
const entry=group=>Object.fromEntries([...group.querySelectorAll('input')].map(input=>[input.name,input.value.trim()]));
async function open(id){
  const aula=aulas.find(a=>a.id===id);if(!aula)return;
  selected=id;
  const box=$('#detalhes');box.hidden=false;
  const records=await api(root+'?oferta='+encodeURIComponent(aula.oferta_id));
  if(selected!==id)return;
  const list=node('div',undefined,'rows');
  box.replaceChildren(node('h2',aula.disciplina),node('p',status(aula),'status'),list);
  const active=records.filter(p=>p.status==='ativo').length;
  const allowed=!aula.encerrado&&Boolean(student.pratica);
  if(!student.pratica)box.append(node('p','Prática clínica não autorizada.'));
  for(const p of records){
    const row=node('article');row.append(node('strong',p.nome),node('p',p.telefone+' · '+p.status));
    if(Boolean(student.pratica)&&p.prazo>Date.now()&&p.status==='ativo'){
      const actions=node('div',undefined,'actions');
      for(const [label,verb] of [['Editar','PATCH'],['Substituir','POST']]){
        actions.append(button(label,()=>{
          row.querySelector('form')?.remove();
          const form=node('form');const group=patientFields(label,verb==='PATCH'?p:{});
          form.append(group,node('button','Salvar'));
          bind(form,async()=>{
            const data=entry(group);
            if(verb==='PATCH'&&!data.cpf&&!data.nascimento)data.manter_identificadores=true;
            const result=await api(root+'/'+p.id,{method:verb,data});
            await refresh();message(result.possivel_conflito?'Cadastro salvo. Possível conflito para avaliação da secretaria.':'Cadastro salvo.');
          });
          row.append(form);group.querySelector('input').focus();
        }));
      }
      actions.append(button('Cancelar',async e=>{
        if(!confirm('Cancelar este cadastro e liberar a vaga?'))return;
        const control=e.currentTarget; control.disabled=true;
        try{await api(root+'/'+p.id,{method:'DELETE'});await refresh();message('Cadastro cancelado. Vaga liberada.');}
        catch(error){message(error.message,true);control.disabled=false;}
      }));row.append(actions);
    }
    list.append(row);
  }
  if(!records.length)list.append(node('p','Nenhum paciente cadastrado.'));
  if(!allowed||active>=2)return;
  const form=node('form');const first=patientFields('Paciente 1');form.append(first,node('p','Informe CPF ou data de nascimento de cada paciente.'));
  let second;
  if(active===0)form.append(button('Adicionar segundo paciente',e=>{
    second=patientFields('Paciente 2');e.currentTarget.replaceWith(second);second.querySelector('input').focus();
  }));
  form.append(node('button','Cadastrar paciente'));
  bind(form,async()=>{
    const result=await api(root,{method:'POST',data:{aula_id:aula.id,pacientes:[first,second].filter(Boolean).map(entry)}});
    await refresh();
    const count=aulas.find(a=>a.id===id)?.quantidade??active+result.pacientes.length;
    message((result.pacientes.length===1?'Paciente cadastrado.':'Pacientes cadastrados.')+' '+(2-count)+' vaga(s) restante(s).'+(result.possivel_conflito?' Possível conflito para avaliação da secretaria.':''));
  });
  box.append(form);
}
const invite=new URLSearchParams(location.hash.slice(1));
const loginData=Object.fromEntries(['matricula','turma','codigo'].map(key=>[key,invite.get(key)]));
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
if(Object.values(loginData).every(Boolean)){
  $('#login').hidden=false;
  bind($('#login'),async ()=>{
    const result=await api('/auth/login',{method:'POST',data:loginData});session(result.token);
    student=await api('/auth/me');$('#nome').textContent=student.nome;$('#vinculo').textContent=student.matricula+' · '+student.turma;
    await refresh();$('#acesso').hidden=true;$('#area').hidden=false;
    $('#login').hidden=true;loginData.codigo=null;
  });
}
$('#sair').addEventListener('click',async()=>{
  try{await api('/auth/logout',{method:'POST'});}catch(e){message(e.message,true);return;}
  session('');selected='';student=null;$('#area').hidden=true;$('#acesso').hidden=false;$('#detalhes').hidden=true;$('#detalhes').replaceChildren();$('#nome').textContent='';$('#vinculo').textContent='';message();
});
