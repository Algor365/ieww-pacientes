import {$, api, button, node} from '../api.js';

const turma=$('#rotacao-turma'), aula=$('#rotacao-aula');
const status=$('#rotacao-status'), editor=$('#rotacao-editor'), board=$('#rotacao-quadro');
const capacity=$('#rotacao-capacidade'), pool=$('#rotacao-disponiveis');
const saveLesson=$('#rotacao-salvar-aula'), saveBase=$('#rotacao-salvar-base');
const times=['08:00–10:00','10:00–12:00','13:00–15:00','15:00–17:00'];
let request=0, data, scale, selected, editing=false;
let selectedDate='';

function tell(value='',error=false){
  status.textContent=value;
  status.classList.toggle('error',error);
}
function option(label,value=''){return new Option(label,value);}
function date(value){return value.split('-').reverse().join('/');}
function path(){
  return '/admin/rotacao?'+new URLSearchParams({turma:turma.value,...(aula.value?{aula:aula.value}:{})});
}
function clear(){
  request++;
  data=scale=selected=null;
  editing=false;
  editor.hidden=true;
  board.replaceChildren();
  pool.replaceChildren();
  tell();
}
export function configurarRotacao(groups=[]){
  clear();
  turma.replaceChildren(option('Selecione a turma'),...groups.map(group=>option(group.codigo+' · '+group.unidade,group.codigo)));
  aula.replaceChildren(option('Selecione a aula'));
  aula.disabled=true;
}
turma.addEventListener('change',async()=>{
  clear();
  aula.replaceChildren(option('Selecione a aula'));
  aula.disabled=true;
  if(!turma.value)return;
  const current=request;
  try{
    const lessons=await api(path());
    if(current!==request)return;
    aula.append(...lessons.map(item=>{
      const entry=option(date(item.dia)+' · '+item.disciplina,item.id);
      entry.dataset.date=item.dia;
      return entry;
    }));
    aula.disabled=!lessons.length;
    if(!lessons.length)tell('Nenhuma aula com paciente-modelo nesta turma.');
  }catch(error){if(current===request)tell(error.message,true);}
});
async function load(){
  clear();
  if(!aula.value)return;
  selectedDate=aula.selectedOptions[0].dataset.date;
  const current=request;
  tell('Carregando escala…');
  try{
    const response=await api(path());
    if(current!==request)return;
    data=response;
    scale=data.escala??{macas:4,vagas:[]};
    capacity.value=scale.macas;
    editor.hidden=false;
    tell(data.mesBase?'Referência da turma: '+data.mesBase.split('-').reverse().join('/')+(data.versaoAula?' · Esta aula tem ajustes manuais.':' · Escala automática.'):
      'Distribua os alunos regulares nos horários e salve a escala inicial. Quem ficar sem maca poderá ser alocado em uma aula específica.');
    render();
  }catch(error){if(current===request)tell(error.message,true);}
}
aula.addEventListener('change',load);
function select(id){
  selected=selected===id?null:id;
  render();
}
function place(id,horario,maca){
  if(!data.alunos.some(aluno=>aluno.matricula===id) ||
     scale.vagas.some(vaga=>vaga.horario===horario&&vaga.maca===maca))return;
  const current=scale.vagas.find(vaga=>vaga.aluno===id);
  if(current)Object.assign(current,{horario,maca});
  else if(!scale.vagas.some(vaga=>vaga.dupla===id))scale.vagas.push({aluno:id,horario,maca});
  selected=null;
  render();
}
function pair(owner,partner){
  if(!data.mesBase||owner.dupla||owner.aluno===partner||!data.alunos.some(aluno=>aluno.matricula===partner))return;
  if(scale.vagas.some(item=>(item.aluno===partner&&item.dupla)||item.dupla===partner)){
    tell('Desfaça a dupla atual antes de mover esse aluno.',true);
    return;
  }
  scale.vagas=scale.vagas.filter(item=>item.aluno!==partner);
  owner.dupla=partner;selected=null;render();
}
function render(){
  const names=new Map(data.alunos.map(aluno=>[aluno.matricula,aluno.nome]));
  const occupied=new Set(scale.vagas.flatMap(vaga=>[vaga.aluno,vaga.dupla]));
  pool.replaceChildren(...data.alunos.filter(aluno=>!occupied.has(aluno.matricula)).map(aluno=>card(aluno.nome,aluno.matricula)));
  if(!pool.childElementCount)pool.append(node('p','Todos os alunos ativos estão alocados.'));
  board.replaceChildren(...times.map((time,horario)=>{
    const column=node('section',undefined,'rotacao-coluna');
    column.append(node('h3',time));
    for(let maca=1;maca<=scale.macas;maca++){
      const slot=node('div',undefined,'rotacao-maca');
      const vaga=scale.vagas.find(item=>item.horario===horario&&item.maca===maca);
      if(!vaga){
        const free=button('Maca '+maca+' · Livre',()=>selected&&place(selected,horario,maca));
        free.disabled=editing;
        slot.append(free);
        slot.addEventListener('dragover',event=>{if(!editing)event.preventDefault();});
        slot.addEventListener('drop',event=>{event.preventDefault();if(!editing)place(event.dataTransfer.getData('text/plain'),horario,maca);});
      }else{
        slot.append(node('strong','Maca '+maca),card(names.get(vaga.aluno)??vaga.aluno,vaga.aluno));
        if(vaga.dupla){
          slot.append(node('p','Dupla: '+(names.get(vaga.dupla)??vaga.dupla)),button('Desfazer dupla',()=>{delete vaga.dupla;render();}));
        }else if(data.mesBase){
          if(selected&&selected!==vaga.aluno&&names.has(selected)){
            slot.append(button('Formar dupla com '+names.get(selected),()=>pair(vaga,selected)));
          }
          slot.addEventListener('dragover',event=>{if(!editing)event.preventDefault();});
          slot.addEventListener('drop',event=>{event.preventDefault();if(!editing)pair(vaga,event.dataTransfer.getData('text/plain'));});
        }
        slot.append(button('Retirar da maca',()=>{
          scale.vagas=scale.vagas.filter(item=>item!==vaga);selected=null;render();
        }));
        for(const patient of data.pacientes.filter(patient=>patient.matricula===vaga.aluno||patient.matricula===vaga.dupla)){
          const partner=names.get(patient.par_matricula);
          slot.append(node('p','Paciente: '+patient.nome+(partner?' · dupla do cadastro: '+partner:'')));
        }
      }
      column.append(slot);
    }
    return column;
  }));
  const pending=data.pacientes.filter(patient=>!occupied.has(patient.matricula));
  $('#rotacao-pendentes').replaceChildren(...pending.map(patient=>node('li',patient.nome+' · '+(names.get(patient.matricula)??patient.matricula))));
  $('#rotacao-sem-maca').hidden=!pending.length;
  saveLesson.hidden=!data.mesBase||selectedDate.slice(0,7)<data.mesBase;
  saveLesson.disabled=editing;
  saveBase.textContent=data.mesBase?'Atualizar referência da turma':'Salvar escala inicial';
  saveBase.disabled=editing;
  editor.disabled=editing;
}
function card(name,id){
  const el=button(name,()=>select(id));
  el.draggable=!editing;
  el.setAttribute('aria-pressed',String(id===selected));
  el.addEventListener('dragstart',event=>{event.dataTransfer.setData('text/plain',id);});
  return el;
}
capacity.addEventListener('change',()=>{
  const value=Number(capacity.value);
  if(!Number.isInteger(value)||value<1||value>50||scale.vagas.some(slot=>slot.maca>value)){
    capacity.value=scale.macas;
    tell('Use de 1 a 50 macas. Mova ou retire os alunos das macas que serão removidas.',true);
    return;
  }
  scale.macas=value;
  render();
});
async function save(tipo){
  if(editing)return;
  if(tipo==='base'&&data.mesBase&&!confirm('Usar esta escala como nova referência? A rotação automática das aulas sem ajuste será recalculada a partir do mês da aula selecionada.'))return;
  if(tipo==='base'&&scale.vagas.some(vaga=>vaga.dupla)){
    tell('Desfaça as duplas antes de gravar a referência. Duplas são ajustes da aula.',true);
    return;
  }
  const current=request;
  editing=true;render();
  try{
    await api(path(),{method:'PUT',data:{tipo,escala:scale,versaoBase:data.versaoBase,versao:tipo==='base'?data.versaoBase:data.versaoAula}});
    if(current!==request)return;
    const savedRequest=request+1;
    await load();
    if(request===savedRequest&&data)tell(tipo==='base'?'Referência da turma salva.':'Ajuste da aula salvo.');
  }catch(error){
    if(current===request)tell(error.message,true);
  }finally{
    if(current===request){editing=false;render();}
  }
}
saveBase.addEventListener('click',()=>void save('base'));
saveLesson.addEventListener('click',()=>void save('aula'));
