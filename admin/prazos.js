import {$,api,message} from '../api.js';

const turma=$('#prazo-turma'),disciplina=$('#prazo-disciplina'),editor=$('#editor'),date=$('#data-limite');
let offers=[];
let selected=null;
let busy=false;
let requestId=0;

async function loadOffers(){
  const current=++requestId;
  const code=turma.value;
  editor.hidden=true;selected=null;offers=[];message();
  disciplina.disabled=true;disciplina.replaceChildren(new Option('Carregando disciplinas…',''));
  if(!code){disciplina.replaceChildren(new Option('Selecione a disciplina',''));return;}
  try{
    const data=await api('/admin/prazos?'+new URLSearchParams({turma:code}));
    if(current!==requestId)return;
    offers=data;
    disciplina.replaceChildren(new Option('Selecione a disciplina',''));
    for(const offer of offers){
      const label=offers.filter(item=>item.disciplina===offer.disciplina).length>1
        ?offer.disciplina+' · ciclo '+offer.ciclo:offer.disciplina;
      disciplina.add(new Option(label,offer.oferta_id));
    }
    if(!offers.length)disciplina.replaceChildren(new Option('Nenhuma disciplina prática cadastrada',''));
    disciplina.disabled=!offers.length;
  }catch(error){if(current!==requestId)return;message(error.message,true);disciplina.replaceChildren(new Option('Selecione a disciplina',''));}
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
  const code=turma.value;
  const current=requestId;
  busy=true;$('#salvar').disabled=true;$('#restaurar').disabled=true;message('Salvando prazo…');
  try{
    await api('/admin/prazos',{method:'PATCH',data:{turma:code,oferta_id:offerId,data_limite}});
    if(current!==requestId)return;
    await loadOffers();
    if(current+1!==requestId)return;
    disciplina.value=offerId;
    showOffer();
    message(data_limite?'Data limite salva.':'Prazo padrão do calendário restaurado.');
  }catch(error){if(current===requestId)message(error.message,true);}
  finally{busy=false;$('#salvar').disabled=false;$('#restaurar').disabled=false;}
}

export function configurarPrazos(groups=[]){
  requestId++;
  turma.replaceChildren(new Option('Selecione a turma',''),...groups.map(group=>new Option(group.codigo+' · '+group.unidade,group.codigo)));
  disciplina.replaceChildren(new Option('Selecione a disciplina',''));
  disciplina.disabled=true;
  editor.hidden=true;
  offers=[];
  selected=null;
  date.value='';
}

turma.addEventListener('change',loadOffers);
disciplina.addEventListener('change',showOffer);
$('#salvar').addEventListener('click',()=>{
  if(!date.value){date.reportValidity();return;}
  save(date.value);
});
$('#restaurar').addEventListener('click',()=>save(null));
