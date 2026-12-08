import {$,api,node,message,bind} from '../api.js';

let formVersion=0;

bind($('#upload'),async data=>{
  const current=formVersion;
  const file=data.arquivo;
  if(file.name.toLowerCase()!=='cronograma.xlsx')throw Error('O arquivo deve se chamar cronograma.xlsx.');
  if(file.size>1024*1024)throw Error('O arquivo pode ter até 1 MB.');
  $('#cronograma-resultado').hidden=true;message('Publicando cronograma…');
  const result=await api('/admin/cronograma?'+new URLSearchParams({arquivo:file.name}),{method:'POST',file});
  if(current!==formVersion)return;
  $('#contagens').replaceChildren(
    node('p',result.publicadas+' aula(s) publicada(s).'),
    node('p',result.ja_publicadas+' já publicada(s).'),
    node('p',result.teoricas+' linha(s) sem paciente-modelo e '+result.passadas+' aula(s) passada(s) ignorada(s).'),
    node('p',result.total_pendencias+' pendência(s) de identificação.'));
  $('#pendencias').replaceChildren(...result.pendencias.map(item=>node('li',
    'Linha '+item.linha+' · '+item.turma+' · '+item.disciplina+' · '+item.motivo)));
  $('#cronograma-resultado').hidden=false;message('Processamento concluído.');
});

export function limparCronograma(){
  formVersion++;
  $('#cronograma-resultado').hidden=true;
  $('#upload').reset();
}
