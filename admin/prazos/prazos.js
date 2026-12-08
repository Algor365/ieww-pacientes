import {$,api,session,message,bind} from '../../api.js';

const turma=$('#turma'),disciplina=$('#disciplina'),editor=$('#editor'),date=$('#data-limite');
let offers=[];
let selected=null;
let busy=false;

async function loadOffers(){
  editor.hidden=true;selected=null;offers=[];message();
  disciplina.disabled=true;disciplina.replaceChildren(new Option('Carregando disciplinas…',''));
  if(!turma.value)return;
  try{
    offers=await api('/admin/prazos?'+new URLSearchParams({turma:turma.value}));
    disciplina.replaceChildren(new Option('Selecione a disciplina',''));
    for(const offer of offers){
      const label=offers.filter(item=>item.disciplina===offer.disciplina).length>1
        ?offer.disciplina+' · ciclo '+offer.ciclo:offer.disciplina;
      disciplina.add(new Option(label,offer.oferta_id));
    }
    if(!offers.length)disciplina.replaceChildren(new Option('Nenhuma disciplina prática cadastrada',''));
    disciplina.disabled=!offers.length;
  }catch(error){message(error.message,true);disciplina.replaceChildren(new Option('Selecione a disciplina',''));}
}

function showOffer(){
  selected=offers.find(offer=>offer.oferta_id===disciplina.value)??null;
  editor.hidden=!selected;
  if(!selected)return;
  $('#contexto').textContent=`${selected.disciplina} · ${turma.value} · ${selected.aulas_praticas} aula(s) prática(s)`;
  date.value=selected.data_limite??'';
  $('#restaurar').hidden=!selected.data_limite;
  $('#prazo-atual').textContent=selected.data_limite
    ?'Data limite manual atual: '+new Date(selected.data_limite+'T12:00:00').toLocaleDateString('pt-BR')
    :'Prazo padrão: quinta-feira anterior à aula, às 23h59 (horário de Brasília).';
}

async function save(data_limite){
  if(!selected||busy)return;
  const offerId=selected.oferta_id;
  busy=true;$('#salvar').disabled=true;$('#restaurar').disabled=true;message('Salvando prazo…');
  try{
    await api('/admin/prazos',{method:'PATCH',data:{turma:turma.value,oferta_id:offerId,data_limite}});
    await loadOffers();
    disciplina.value=offerId;
    showOffer();
    message(data_limite?'Data limite salva.':'Prazo padrão do calendário restaurado.');
  }catch(error){message(error.message,true);}
  finally{busy=false;$('#salvar').disabled=false;$('#restaurar').disabled=false;}
}

bind($('#login'),async data=>{
  const result=await api('/admin/login',{method:'POST',data});
  session(result.token);
  const profile=await api('/auth/me');
  if(!profile.gerencia_prazos){session('');throw new Error('Esta conta não tem permissão para definir prazos.');}
  const groups=await api('/admin/consulta/turmas');
  turma.replaceChildren(new Option('Selecione a turma',''),...groups.map(group=>new Option(group.codigo+' · '+group.unidade,group.codigo)));
  $('#acesso').hidden=true;$('#area').hidden=false;$('#login').reset();turma.focus();
});

turma.addEventListener('change',loadOffers);
disciplina.addEventListener('change',showOffer);
$('#salvar').addEventListener('click',()=>{
  if(!date.value){date.reportValidity();return;}
  save(date.value);
});
$('#restaurar').addEventListener('click',()=>save(null));
$('#sair').addEventListener('click',async()=>{
  try{await api('/auth/logout',{method:'POST'});session('');$('#area').hidden=true;$('#acesso').hidden=false;turma.value='';disciplina.replaceChildren(new Option('Selecione a disciplina',''));editor.hidden=true;message();}
  catch(error){message(error.message,true);}
});
