import {$,api,session,node,button,message,bind,field} from '../api.js';
const titles={dashboard:'Painel',alunos:'Alunos',turmas:'Turmas',vinculos:'Vínculos',disciplinas:'Disciplinas',ofertas:'Ofertas',aulas:'Calendário',
  pacientes:'Pacientes e relatórios',auditoria:'Auditoria',importacao:'Importar CSV',credenciais:'Credenciais',configuracoes:'Configurações'};
const active=['ativo','Ativo','checkbox',true];
const specs={
  alunos:[['matricula','Matrícula'],['nome','Nome completo'],['situacao','Situação','select',['ativo','trancado','bloqueado','inativo']],['pratica','Prática clínica autorizada','checkbox',false]],
  turmas:[['id','ID para editar','text','',false],['codigo','Código'],['nome','Nome'],['unidade','Cidade / unidade'],['ciclo','Ciclo'],active],
  vinculos:[['matricula','Matrícula'],['turma','Código da turma'],['remover','Desvincular','checkbox',false]],
  disciplinas:[['id','ID para editar','text','',false],['nome','Nome'],['descricao','Descrição','textarea','',false],active],
  ofertas:[['turma','Código da turma'],['disciplina_id','Disciplina','ref','disciplinas']],
  aulas:[['id','ID para editar','text','',false],['oferta_id','Oferta','ref','ofertas'],['dia','Data','date'],
    ['inicio','Início','time'],['termino','Término','time'],['turno','Turno','select',['matutino','vespertino','noturno']],
    ['exige_paciente_modelo','Exige paciente-modelo','checkbox',true],['antecedencia','Antecedência em horas','number',48],active],
  importacao:[['csv','CSV com matrícula, nome e turma','textarea']],
  credenciais:[['matricula','Matrícula'],['turma','Código da turma']],
  configuracoes:[['restringir_bloqueado','Restringir aluno bloqueado','checkbox',true]]
};
let role='',current='';
const content=$('#conteudo');
const canEdit=()=>role==='secretaria';
const apiAdmin=(path,options)=>api('/admin/'+path,options);
const names={alunos:'Alunos',turmas:'Turmas',aulas_praticas:'Próximas aulas práticas',pacientes:'Pacientes ativos',incompletos:'Cadastros incompletos',prazos_encerrados:'Prazos encerrados'};
const showError=error=>message(error.message,true);
const hours=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(value);
async function createForm(target,fields,submit,record={}){
  const form=node('form');
  for(const [key,label,type,value,required] of fields){
    if(type==='select'||type==='ref'){
      const wrap=node('label',label);const select=node('select');select.name=key;select.required=true;
      const options=type==='select'?value.map(v=>({id:v,nome:v})):await apiAdmin(value);
      if(type==='ref'&&value==='ofertas'){
        for(let page=2,more=options.length===500;more;page++){
          const next=await apiAdmin('ofertas?pagina='+page);options.push(...next);more=next.length===500;
        }
      }
      for(const item of options){
        const option=node('option',item.nome??[item.turma??item.turma_id,item.disciplina??item.disciplina_id,item.ciclo].join(' · '));
        option.value=item.id;option.selected=item.id===record[key];select.append(option);
      }
      wrap.append(select);form.append(wrap);
    } else form.append(field(key,label,type,type==='checkbox'?(record[key]??value):(record[key]??value),required));
  }
  form.append(field('justificativa','Justificativa'),node('button','Salvar'));
  bind(form,async data=>{
    for(const input of form.querySelectorAll('input[type=checkbox],input[type=number]'))data[input.name]=input.type==='checkbox'?input.checked:Number(input.value);
    await submit(data);
  });
  target.append(form);
}
function cards(rows){
  const div=node('div',undefined,'rows');
  for(const item of rows){
    const row=node('article');
    for(const [key,value] of Object.entries(item))row.append(node('p',key.replaceAll('_',' ')+': '+String(value??'')));
    div.append(row);
  }
  return div;
}
async function load(key,editing,page=1,term=''){
  current=key;message();content.replaceChildren(node('h2',titles[key]));
  for(const b of $('#nav').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.textContent===titles[key]));
  if(key==='dashboard'){
    const result=await apiAdmin(key);if(current!==key)return;
    const grid=node('div',undefined,'grid');
    for(const [k,v] of Object.entries(result)){const card=node('article',undefined,'card');card.append(node('h3',names[k]),node('p',String(v),'status'));grid.append(card);}
    content.append(grid);return;
  }
  if(key==='pacientes'){
    const form=node('form');
    for(const filter of ['matricula','aluno','turma','disciplina','data','paciente','aula','oferta'])form.append(field(filter,filter==='matricula'?'Matrícula':filter,filter==='data'?'date':'text','',false));
    const results=node('div');
    form.append(node('button','Pesquisar'),button('Exportar CSV',async()=>{
      try{
        const params=new URLSearchParams(new FormData(form));
        const blob=await apiAdmin('relatorio.csv?'+params,{raw:true});
        const url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download='pacientes-modelo.csv';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),500);
      }catch(e){showError(e);}
    }));
    bind(form,async data=>{
      const rows=await apiAdmin('pacientes?'+new URLSearchParams(data));results.replaceChildren();
      if(!rows.length)results.append(node('p','Nenhum cadastro encontrado.'));
      for(const item of rows){
        const row=cards([item]);results.append(row);
        if(!canEdit()||item.status!=='ativo')continue;
        for(const [label,method] of [['Cancelar','DELETE'],['Substituir','POST']]){
          row.append(button(label,async()=>{
            row.querySelector('form')?.remove();
            const fields=method==='DELETE'?[]:[['nome','Nome completo'],['telefone','WhatsApp','tel'],['cpf','CPF','text','',false],['nascimento','Data de nascimento','date','',false]];
            await createForm(row,fields,async payload=>{
              await apiAdmin('pacientes/'+item.id,{method,data:payload});
              form.requestSubmit();
            });
          }));
        }
      }
    });
    content.append(form,results);return;
  }
  if(canEdit()&&specs[key]){
    if(key==='importacao')content.append(node('p','Cadastre as turmas primeiro. Cabeçalho: matricula;nome;turma. Até 45 registros por arquivo.'));
    const details=node('details');details.open=true;details.append(node('summary',editing?'Editar registro':'Adicionar ou atualizar'));content.append(details);
    if(key==='importacao'){
      const file=field('arquivo','Selecionar arquivo CSV','file','',false);
      file.querySelector('input').accept='.csv,text/csv';details.append(file);
      file.addEventListener('change',async e=>{
        const selected=e.target.files?.[0];if(selected&&selected.size<=160000)details.querySelector('textarea').value=await selected.text();
        else if(selected)message('Arquivo acima de 160 KB.',true);
      });
    }
    await createForm(details,specs[key],async data=>{
      const result=await apiAdmin(key,{method:'POST',data});
      if(key==='credenciais'){
        details.querySelector('form').reset();
        const link=new URL('../',location.href);
        link.hash=new URLSearchParams({matricula:data.matricula,turma:data.turma,codigo:result.codigo});
        const output=field('link','Link individual. Compartilhe apenas com o aluno.','url',link.href,false);
        const input=output.querySelector('input');input.readOnly=true;
        details.querySelector('[data-link]')?.remove();
        output.dataset.link='';details.append(output);input.select();
        message('Link individual gerado. O link anterior foi revogado.');
      }else{
        await load(key);
        message(result.total?'Importados '+result.total+' aluno(s).':'Alteração registrada.');
      }
    },editing);
  }
  if(['importacao','credenciais'].includes(key))return;
  const paged=['alunos','ofertas','vinculos'].includes(key);
  if(key==='alunos'){
    const search=node('form');search.append(field('q','Buscar por nome ou matrícula','search',term,false),node('button','Buscar'));
    bind(search,data=>load(key,undefined,1,data.q));content.append(search);
  }
  const rows=await apiAdmin(key+(paged?'?'+new URLSearchParams({pagina:page,q:term}):''));if(current!==key)return;
  if(paged&&(page>1||rows.length===500)){
    const controls=node('div',undefined,'actions');
    if(page>1)controls.append(button('Página anterior',()=>load(key,undefined,page-1,term).catch(showError)));
    if(rows.length===500)controls.append(button('Próxima página',()=>load(key,undefined,page+1,term).catch(showError)));
    content.append(controls);
  }
  if(!rows.length){content.append(node('p','Nenhum registro.'));return;}
  const list=cards(rows);
  if(canEdit()&&['alunos','turmas','disciplinas','aulas','configuracoes'].includes(key))
    [...list.children].forEach((row,i)=>{
      row.append(button('Editar',()=>load(key,key==='aulas'?{...rows[i],inicio:hours(rows[i].inicio),termino:hours(rows[i].termino)}:
        key==='configuracoes'?{restringir_bloqueado:rows[i].valor}:rows[i]).catch(showError)));
    });
  content.append(list);
}
bind($('#login'),async data=>{
  session((await apiAdmin('login',{method:'POST',data})).token);
  const user=await api('/auth/me');if(!user.papel)throw Error('Acesso reservado à secretaria.');
  role=user.papel;
  $('#nav').replaceChildren(...Object.entries(titles).filter(([k])=>canEdit()||!['importacao','credenciais'].includes(k)).map(([k,v])=>button(v,()=>load(k).catch(showError))));
  await load('dashboard');$('#acesso').hidden=true;$('#area').hidden=false;$('#login').reset();
});
$('#sair').addEventListener('click',async()=>{
  try{await api('/auth/logout',{method:'POST'});session('');role='';current='';content.replaceChildren();$('#nav').replaceChildren();$('#area').hidden=true;$('#acesso').hidden=false;message();}
  catch(e){showError(e);}
});
