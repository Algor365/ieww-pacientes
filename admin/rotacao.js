import {$, api, button, node} from '../api.js';

const turma=$('#rotacao-turma'), aula=$('#rotacao-aula');
const status=$('#rotacao-status'), editor=$('#rotacao-editor'), board=$('#rotacao-quadro');
const capacity=$('#rotacao-capacidade'), pool=$('#rotacao-disponiveis');
const saveLesson=$('#rotacao-salvar-aula'), saveBase=$('#rotacao-salvar-base');
const times=['08:00–10:00','10:00–12:00','13:00–15:00','15:00–17:00'];
let request=0, data, scale, selected, editing=false;
let selectedDate='',original='';
let dias=null,dia=0;
const clinica=$('#rotacao-clinica');
function abrirDia(i){
  dia=i;
  scale=dias[i];
  selected=null;
  capacity.value=scale.macas;
  tell('Editando dia '+(dia+1)+' · Salve os dois dias juntos.');
  render();
}
$('#clinica-editar').onclick=()=>{
  const c=data.clinica;
  dias=c.dias.length?structuredClone(c.dias):[0,1].map(()=>({macas:scale.macas,vagas:[]}));
  if(!c.dias.length)dias[c.posicao]=structuredClone(scale);
  data.dependencias=[];
  data.pacientes=[];
  abrirDia(c.posicao);
};
$('#clinica-trocar').onclick=()=>abrirDia(1-dia);
$('#clinica-cancelar').onclick=load;
function noOutroDia(id){
  const c=data.clinica;
  const outra=dias?dias[1-dia]:c&&(!c.mes||c.mes===selectedDate.slice(0,7))&&!data.versaoAula?c.dias[1-c.posicao]:null;
  return outra?.vagas.some(v=>v.aluno===id||v.dupla===id);
}
const anterior=$('#rotacao-anterior'),proxima=$('#rotacao-proxima'),recarregar=$('#rotacao-recarregar');
const alocarAluno=$('#rotacao-alocar-aluno'),alocarMaca=$('#rotacao-alocar-maca');
const titular=$('#rotacao-dupla-titular'),acompanhante=$('#rotacao-dupla-acompanhante');
const pauseSelect=$('#rotacao-pausa-aluno'),pauseList=$('#rotacao-pausados');
const alterada=()=>JSON.stringify(scale)!==original;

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
  if(dias)turma.disabled=aula.disabled=false;
  dias=null;
  data=scale=selected=null;
  editing=false;
  editor.hidden=true;
  editor.inert=false;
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
      const entry=option(date(item.dia)+' · '+item.turno+' · '+item.disciplina,item.id);
      entry.dataset.date=item.dia;
      return entry;
    }));
    aula.disabled=!lessons.length;
    if(!lessons.length)tell('Nenhuma aula com paciente-modelo nesta turma.');
  }catch(error){if(current===request)tell(error.message,true);}
});
const mudancas='BroadcastChannel' in window?new BroadcastChannel('ieww-rotacao'):null;
export function avisarMudancaDependencia(){
  mudancas?.postMessage('atualizar');
  if(!$('#rotacao-painel').hidden)void atualizarRotacaoAberta();
}
mudancas?.addEventListener('message',()=>{
  if(!$('#rotacao-painel').hidden)void atualizarRotacaoAberta();
});
export async function atualizarRotacaoAberta(){
  if(!aula.value||editing)return;
  if(!data||!alterada())return load();
  // Reconciliar somente as reservas sem substituir a escala que está em edição.
  const current=++request;
  try{
    const resposta=await api(path());
    if(current!==request||editing)return;
    if(data.dependencias.some(dep=>dep.matricula===selected))selected=null;
    data.pacientes=resposta.pacientes;
    data.dependencias=resposta.dependencias;
    const ativas=vagasAtivas();
    const conflito=data.dependencias.some(dep=>dep.maca>scale.macas||
      ativas.some(vaga=>mesmaMaca(vaga,dep.horario,dep.maca)));
    render();
    tell(conflito?'Uma reserva conflita com os ajustes locais. Confira a escala antes de salvar.':
      'Reservas atualizadas. Seus ajustes ainda não foram salvos.',conflito);
  }catch(error){
    if(current===request)tell('Não foi possível atualizar as vagas. '+error.message,true);
  }
}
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
    original=JSON.stringify(scale);
    editor.hidden=false;
    if(data.clinica&&!data.versaoAula&&(!data.clinica.mes||data.clinica.mes===selectedDate.slice(0,7))){
      tell('Prática clínica · '+date(selectedDate)+' · '+(scale.vagas.length?'Confira a escala desta data.':'Distribua os alunos nas macas livres e salve esta data.'));
    }else tell(data.mesBase?'Referência da turma: '+data.mesBase.split('-').reverse().join('/')+(data.versaoAula?' · Esta aula tem ajustes manuais.':' · Escala automática.'):
      'Distribua os alunos regulares nos horários e salve a escala inicial. Quem ficar sem maca poderá ser alocado em uma aula específica.');
    render();
  }catch(error){if(current===request)tell(error.message,true);}
}
aula.addEventListener('change',load);
for(const [control,offset] of [[anterior,-1],[proxima,1]]){
  control.addEventListener('click',()=>{
    aula.selectedIndex+=offset;
    void load();
  });
}
recarregar.addEventListener('click',()=>{
  if(!alterada()||confirm('Descartar os ajustes ainda não salvos?'))void load();
});
$('#rotacao-cancelar-selecao').addEventListener('click',()=>select(selected));

function select(id){
  if(editing)return;
  selected=selected===id?null:id;
  render();
}
function mesmaMaca(item,horario,maca){return item.horario===horario&&item.maca===maca;}
function estaPausado(id){return data.pausas.some(item=>item.matricula===id);}
function vagasAtivas(){
  return scale.vagas.flatMap(vaga=>{
    const titularFora=estaPausado(vaga.aluno),duplaFora=!vaga.dupla||estaPausado(vaga.dupla);
    if(titularFora&&duplaFora)return [];
    return [{...vaga,aluno:titularFora?vaga.dupla:vaga.aluno,dupla:titularFora||duplaFora?undefined:vaga.dupla,original:vaga}];
  });
}
function disponivel(horario,maca){
  return ![...vagasAtivas(),...data.dependencias].some(item=>mesmaMaca(item,horario,maca));
}
function place(id,horario,maca){
  if(editing||!disponivel(horario,maca))return;
  const dependencia=data.dependencias.find(item=>item.matricula===id);
  if(dependencia){
    if(alterada()){tell('Salve ou descarte os ajustes antes de mover uma dependência reservada.',true);return;}
    void moverDependencia(dependencia,horario,maca);
    return;
  }
  if(noOutroDia(id)||estaPausado(id)||!data.alunos.some(aluno=>aluno.matricula===id)||scale.vagas.some(vaga=>vaga.dupla===id))return;
  if(scale.vagas.some(item=>mesmaMaca(item,horario,maca))){
    tell('Esta maca foi liberada pela pausa. A posição do aluno fica guardada na escala para o retorno.',true);
    return;
  }
  const current=scale.vagas.find(vaga=>vaga.aluno===id);
  if(current)Object.assign(current,{horario,maca});
  else scale.vagas.push({aluno:id,horario,maca});
  selected=null;
  render();
}
async function moverDependencia(dependencia,horario,maca){
  const current=request;
  editing=true;render();
  try{
    await api(path(),{method:'PATCH',data:{matricula:dependencia.matricula,horario,maca,
      horarioAnterior:dependencia.horario,macaAnterior:dependencia.maca}});
    if(current!==request)return;
    Object.assign(dependencia,{horario,maca});
    selected=null;
    tell('Dependência movida para '+times[horario]+' · Maca '+maca+'.');
  }catch(error){if(current===request)tell(error.message,true);}
  finally{if(current===request){editing=false;render();}}
}
function pair(owner,partner){
  if(editing||(!dias&&!data.mesBase)||noOutroDia(partner)||!owner||owner.dupla||owner.aluno===partner||estaPausado(owner.aluno)||estaPausado(partner)||
     !data.alunos.some(aluno=>aluno.matricula===partner)||data.dependencias.some(item=>item.matricula===partner))return;
  if(scale.vagas.some(item=>(item.aluno===partner&&item.dupla)||item.dupla===partner)){
    tell('Desfaça a dupla atual antes de mover esse aluno.',true);
    return;
  }
  scale.vagas=scale.vagas.filter(item=>item.aluno!==partner);
  owner.dupla=partner;selected=null;render();
}
function person(name,id,dependency=false){
  const el=button(name,()=>select(id),'secondary rotacao-pessoa'+(dependency?' dependencia':''));
  el.draggable=!editing;
  el.setAttribute('aria-pressed',String(id===selected));
  el.addEventListener('dragstart',event=>{event.dataTransfer.setData('text/plain',id);});
  return el;
}
function drop(element,callback){
  element.addEventListener('dragover',event=>{if(!editing)event.preventDefault();});
  element.addEventListener('drop',event=>{
    event.preventDefault();
    if(!editing)callback(event.dataTransfer.getData('text/plain'));
  });
}
function resumo(label,value){
  const item=node('div');
  item.append(node('dt',label),node('dd',String(value)));
  return item;
}
function preencher(select,placeholder,choices){
  const old=select.value;
  select.replaceChildren(option(placeholder),...choices.map(([value,label])=>option(label,value)));
  if(choices.some(([value])=>value===old))select.value=old;
}
function render(){
  const names=new Map([...data.alunos,...data.dependencias].map(aluno=>[aluno.matricula,aluno.nome]));
  const ativas=vagasAtivas();
  const partners=new Set(ativas.filter(vaga=>vaga.dupla).map(vaga=>vaga.dupla));
  const occupied=new Set([...ativas.map(vaga=>vaga.aluno),...partners,...data.dependencias.map(item=>item.matricula)]);
  const semMaca=data.alunos.filter(aluno=>!noOutroDia(aluno.matricula)&&!occupied.has(aluno.matricula)&&!estaPausado(aluno.matricula));
  const livres=[];
  const ocupadas=new Set([...ativas,...data.dependencias].filter(v=>v.maca<=scale.macas).map(v=>v.horario+':'+v.maca));
  $('#rotacao-resumo').replaceChildren(
    resumo('Alunos da turma',data.alunos.length),resumo('Duplas na aula',partners.size),
    resumo('Dependências alocadas',data.dependencias.length),
    resumo('Macas livres',scale.macas*times.length-ocupadas.size),
    resumo('Alunos sem maca',semMaca.length)
  );
  pool.replaceChildren(...semMaca.map(aluno=>person(aluno.nome,aluno.matricula)));
  if(!pool.childElementCount)pool.append(node('p','Nenhum aluno disponível sem maca.'));
  const dependencias=$('#rotacao-dependencias');
  dependencias.replaceChildren(...data.dependencias.map(dep=>person(dep.nome+' · '+times[dep.horario]+' · Maca '+dep.maca,dep.matricula,true)));
  if(!data.dependencias.length)dependencias.append(node('p','Nenhuma dependência reservada nesta aula.'));
  $('#rotacao-selecao').hidden=!selected;
  $('#rotacao-selecionado').textContent=selected?(names.get(selected)??selected)+' selecionado. Escolha uma maca livre.':'';
  board.replaceChildren(...times.map((time,horario)=>{
    const column=node('section',undefined,'rotacao-coluna');
    const used=[...ocupadas].filter(id=>id.startsWith(horario+':')).length;
    const heading=node('div',undefined,'rotacao-coluna-cabecalho');
    heading.append(node('h3',time),node('span',used+'/'+scale.macas,'rotacao-contador'));
    column.append(heading);
    for(let maca=1;maca<=scale.macas;maca++){
      const vaga=ativas.find(item=>mesmaMaca(item,horario,maca));
      const referencia=scale.vagas.find(item=>mesmaMaca(item,horario,maca));
      const dep=data.dependencias.find(item=>mesmaMaca(item,horario,maca));
      const type=dep?'dependencia':vaga?.dupla?'dupla':vaga?'regular':'livre';
      const slot=node('div',undefined,'rotacao-maca '+type);
      slot.append(node('strong','Maca '+maca));
      if(dep){
        slot.append(person(dep.nome,dep.matricula,true),node('p','Dependência'));
      }else if(vaga){
        const ajustavel=vaga.aluno===vaga.original.aluno&&!estaPausado(vaga.original.dupla);
        slot.append(ajustavel?person(names.get(vaga.aluno)??vaga.aluno,vaga.aluno):node('p',names.get(vaga.aluno)??vaga.aluno));
        if(vaga.dupla){
          slot.append(node('p','Acompanhante: '+(names.get(vaga.dupla)??vaga.dupla)),
            button('Desfazer dupla',()=>{delete vaga.original.dupla;render();},'secondary rotacao-acao'));
        }else if(ajustavel&&(dias||data.mesBase)&&!vaga.original.dupla){
          if(selected&&selected!==vaga.aluno&&!data.dependencias.some(item=>item.matricula===selected)){
            slot.append(button('Formar dupla com '+names.get(selected),()=>pair(vaga.original,selected),'secondary rotacao-acao'));
          }
          drop(slot,id=>pair(vaga.original,id));
        }
        if(ajustavel)slot.append(button('Retirar da maca',()=>{scale.vagas=scale.vagas.filter(item=>item!==vaga.original);selected=null;render();},
          'secondary rotacao-acao'));
      }else{
        if(!referencia||data.dependencias.length)livres.push([horario+':'+maca,time+' · Maca '+maca+(referencia?' · Liberada pela pausa':'')]);
        const free=button('Maca '+maca+' · Livre',()=>selected&&place(selected,horario,maca));
        free.disabled=editing;
        slot.append(free);
        if(referencia)slot.append(node('p','Posição de referência preservada'));
        drop(slot,id=>place(id,horario,maca));
      }
      const aluno=dep?.matricula??vaga?.aluno;
      for(const patient of data.pacientes.filter(patient=>patient.matricula===aluno||patient.matricula===vaga?.dupla)){
        const partner=names.get(patient.par_matricula);
        slot.append(node('p','Paciente: '+patient.nome+(partner?' · dupla do cadastro: '+partner:'')));
      }
      column.append(slot);
    }
    return column;
  }));
  const pending=data.pacientes.filter(patient=>!occupied.has(patient.matricula));
  $('#rotacao-pendentes').replaceChildren(...pending.map(patient=>node('li',patient.nome+' · '+(names.get(patient.matricula)??patient.matricula))));
  $('#rotacao-sem-maca').hidden=!pending.length;
  const options=data.alunos.filter(aluno=>!noOutroDia(aluno.matricula)&&!estaPausado(aluno.matricula)&&!scale.vagas.some(vaga=>vaga.dupla===aluno.matricula)&&
    !data.dependencias.some(dep=>dep.matricula===aluno.matricula)).map(aluno=>[aluno.matricula,aluno.nome]);
  preencher(alocarAluno,'Selecione quem será alocado',[
    ...options,...data.dependencias.map(dep=>[dep.matricula,dep.nome+' · Dependência'])
  ]);
  preencher(alocarMaca,'Selecione uma maca livre',livres);
  preencher(titular,'Selecione o titular',scale.vagas.filter(vaga=>!vaga.dupla&&!estaPausado(vaga.aluno)).map(vaga=>[vaga.aluno,names.get(vaga.aluno)??vaga.aluno]));
  preencher(acompanhante,'Selecione o acompanhante',options);
  $('#rotacao-dupla').hidden=!dias&&!data.mesBase;
  const c=data.clinica;
  clinica.hidden=!c;
  if(c){
    $('#clinica-info').textContent=dias
      ? 'Dia '+(dia+1)+' · '+dias[0].vagas.length+' vagas ocupadas no dia 1 e '+dias[1].vagas.length+' no dia 2. Para trocar de dia, retire da maca e aloque no outro dia.'
      : 'Dia '+(c.posicao+1)+' · '+(c.mes?(c.passo>=4?'Ciclo encerrado.':'Referência '+c.mes+'.'):'Salve cada data separadamente ou defina os dois dias juntos. A segunda data começa com as macas livres.');
    $('#clinica-editar').hidden=Boolean(dias||c.mes&&c.mes!==selectedDate.slice(0,7));
    $('#clinica-trocar').hidden=$('#clinica-cancelar').hidden=!dias;
    $('#clinica-trocar').textContent='Editar dia '+(2-dia);
  }
  const referenciaDoDia=c&&!dias&&!data.versaoAula&&(!c.mes||c.mes===selectedDate.slice(0,7));
  saveBase.hidden=Boolean(c&&!dias&&!referenciaDoDia);
  turma.disabled=aula.disabled=Boolean(dias);
  renderPausas(names);
  anterior.disabled=editing||Boolean(dias)||aula.selectedIndex<=1;
  proxima.disabled=editing||Boolean(dias)||aula.selectedIndex>=aula.options.length-1;
  recarregar.disabled=editing||Boolean(dias);
  saveLesson.hidden=Boolean(dias)||Boolean(referenciaDoDia&&!scale.vagas.length&&!data.clinica.mes)||!data.mesBase||selectedDate.slice(0,7)<data.mesBase;
  saveLesson.disabled=editing;
  saveBase.textContent=referenciaDoDia?'Salvar rotação de '+date(selectedDate):dias?'Salvar os dois dias':data.mesBase?'Atualizar referência da turma':'Salvar escala inicial';
  saveBase.disabled=editing;
  editor.inert=editing;
}
function renderPausas(names){
  $('#rotacao-pausas').hidden=Boolean(dias)||!data.alunosReferencia.length;
  const options=data.alunos.filter(aluno=>data.alunosReferencia.includes(aluno.matricula)&&!estaPausado(aluno.matricula));
  preencher(pauseSelect,'Selecione o aluno',options.map(aluno=>[aluno.matricula,aluno.nome]));
  atualizarAcoesPausa();
  const matriculas=new Set(data.pausas.map(pausa=>pausa.matricula));
  pauseList.replaceChildren(...Array.from(matriculas,matricula=>{
    const pausas=data.pausas.filter(pausa=>pausa.matricula===matricula);
    const bloqueio=pausas.find(pausa=>pausa.tipo==='bloqueio'&&!pausa.fim)??pausas.find(pausa=>pausa.tipo==='bloqueio');
    const retirada=pausas.find(pausa=>pausa.tipo==='mes');
    const retorno=bloqueio?.fim??retirada?.fim;
    const situacao=bloqueio&&!bloqueio.fim?'Travado':retorno?'Retorno em '+retorno.split('-').reverse().join('/'):'Retirado neste mês';
    const row=node('li');
    row.append(node('span',(names.get(matricula)??matricula)+' · '+situacao));
    if(bloqueio&&!bloqueio.fim)row.append(button('Destravar para o próximo mês',()=>void aplicarPausa(matricula,'destravar')));
    if(bloqueio?.fim)row.append(button('Manter travado',()=>void aplicarPausa(matricula,'travar')));
    if(retirada&&!bloqueio)row.append(button('Repor neste mês',()=>void aplicarPausa(matricula,'repor_mes')),
      button('Travar rotação',()=>void aplicarPausa(matricula,'travar')));
    return row;
  }));
}
function atualizarAcoesPausa(){
  $('#rotacao-retirar-mes').disabled=!pauseSelect.value||editing;
  $('#rotacao-travar').disabled=!pauseSelect.value||editing;
}
pauseSelect.addEventListener('change',atualizarAcoesPausa);
$('#rotacao-retirar-mes').addEventListener('click',()=>void aplicarPausa(pauseSelect.value,'retirar_mes'));
$('#rotacao-travar').addEventListener('click',()=>void aplicarPausa(pauseSelect.value,'travar'));
async function aplicarPausa(matricula,acao){
  if(!matricula||editing)return;
  if(alterada()){tell('Salve ou descarte os ajustes da escala antes de alterar a pausa.',true);return;}
  const current=request;
  editing=true;render();
  try{
    const result=await api(path(),{method:'PATCH',data:{matricula,acao}});
    if(current!==request)return;
    data.pausas=result.pausas;
    selected=null;
    tell({retirar_mes:'Aluno retirado deste mês. O retorno segue a rotação do mês seguinte.',
      repor_mes:'Aluno reposto na rotação deste mês.',
      travar:'Aluno travado na rotação a partir do mês selecionado.',
      destravar:'Aluno destravado. O retorno começa no mês seguinte.'}[acao]);
  }catch(error){if(current===request)tell(error.message,true);}
  finally{if(current===request){editing=false;render();}}
}
$('#rotacao-capacidade-form').addEventListener('submit',event=>{
  event.preventDefault();
  if(editing)return;
  const value=Number(capacity.value);
  if(!Number.isInteger(value)||value<1||value>50||[...scale.vagas,...data.dependencias].some(slot=>slot.maca>value)){
    capacity.value=scale.macas;
    tell('Use de 1 a 50 macas. Libere primeiro as macas que serão removidas.',true);
    return;
  }
  if(dias&&dias.some(d=>d.vagas.some(v=>v.maca>value))){
    capacity.value=scale.macas;
    tell('Há macas ocupadas no outro dia. Libere antes de reduzir.',true);
    return;
  }
  if(dias)dias.forEach(d=>d.macas=value);
  scale.macas=value;
  render();
});
$('#rotacao-alocar').addEventListener('submit',event=>{
  event.preventDefault();
  const [horario,maca]=alocarMaca.value.split(':').map(Number);
  place(alocarAluno.value,horario,maca);
});
$('#rotacao-dupla').addEventListener('submit',event=>{
  event.preventDefault();
  pair(scale.vagas.find(vaga=>vaga.aluno===titular.value),acompanhante.value);
});

async function save(tipo){
  if(editing)return;
  if(dias&&tipo==='clinica'&&!confirm('Salvar os dois dias para os quatro meses a partir de '+selectedDate.slice(0,7)+'? Ajustes manuais de aulas continuam valendo.'))return;
  let referencia=dias;
  if(tipo==='base'&&data.clinica){
    const c=data.clinica;
    referencia=c.dias.length?structuredClone(c.dias):[0,1].map(()=>({macas:scale.macas,vagas:[]}));
    referencia[c.posicao]=scale;
    const outra=referencia[1-c.posicao];
    if(outra.vagas.some(v=>v.maca>scale.macas)){
      tell('Há macas ocupadas no outro dia. Libere antes de reduzir.',true);
      return;
    }
    outra.macas=scale.macas;
    tipo='clinica';
  }
  if(tipo==='base'&&data.mesBase&&!confirm('Usar esta escala como nova referência? A rotação automática das aulas sem ajuste será recalculada a partir do mês da aula selecionada.'))return;
  if(tipo==='base'&&scale.vagas.some(vaga=>vaga.dupla)){
    tell('Desfaça as duplas antes de gravar a referência. Duplas são ajustes da aula.',true);
    return;
  }
  const mensagem=tipo==='clinica'?(dias?'Referência dos dois dias salva.':'Rotação de '+date(selectedDate)+' salva.'):tipo==='base'?'Referência da turma salva.':'Ajuste da aula salvo.';
  const current=request;
  editing=true;render();
  try{
    await api(path(),{method:'PUT',data:{tipo,dias:referencia,versaoClinica:data.clinica?.versao,escala:scale,versaoBase:data.versaoBase,versao:tipo==='base'?data.versaoBase:data.versaoAula}});
    if(current!==request)return;
    const savedRequest=request+1;
    await load();
    if(request===savedRequest&&data)tell(mensagem);
  }catch(error){
    if(current===request)tell(error.message,true);
  }finally{
    if(current===request){editing=false;render();}
  }
}
saveBase.addEventListener('click',()=>void save(dias?'clinica':'base'));
saveLesson.addEventListener('click',()=>void save('aula'));
