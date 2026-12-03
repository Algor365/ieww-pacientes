import {$,api,session,node,message,bind} from '../api.js';

bind($('#login'),async data=>{
  session((await api('/admin/login',{method:'POST',data})).token);
  const profile=await api('/auth/me');
  if(!profile.importa_cronograma){
    await api('/auth/logout',{method:'POST'});session('');
    throw Error('Esta conta não tem autorização para publicar o cronograma.');
  }
  $('#login').reset();$('#acesso').hidden=true;$('#area').hidden=false;
  $('#upload input').focus();
});
bind($('#upload'),async data=>{
  const file=data.arquivo;
  if(file.name.toLowerCase()!=='cronograma.xlsx')throw Error('O arquivo deve se chamar cronograma.xlsx.');
  if(file.size>1024*1024)throw Error('O arquivo pode ter até 1 MB.');
  $('#resultado').hidden=true;message('Publicando cronograma…');
  const result=await api('/admin/cronograma?'+new URLSearchParams({arquivo:file.name}),{method:'POST',file});
  $('#contagens').replaceChildren(
    node('p',result.publicadas+' aula(s) publicada(s).'),
    node('p',result.ja_publicadas+' já publicada(s).'),
    node('p',result.teoricas+' linha(s) sem indicação de paciente-modelo e '+result.passadas+' prática(s) passada(s).'),
    node('p',result.total_pendencias+' pendência(s) de identificação.'));
  $('#pendencias').replaceChildren(...result.pendencias.map(item=>node('li',
    'Linha '+item.linha+' · '+item.turma+' · '+item.disciplina+' · '+item.motivo)));
  $('#resultado').hidden=false;message('Processamento concluído.');
});
$('#sair').addEventListener('click',async()=>{
  try{
    await api('/auth/logout',{method:'POST'});session('');
    $('#area').hidden=true;$('#acesso').hidden=false;$('#resultado').hidden=true;$('#upload').reset();message();
  }catch(error){message(error.message,true);}
});
