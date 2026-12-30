import {$,api,node,message,bind,button} from '../api.js';

const capabilities=[
  ['consulta_pacientes','Consultar pacientes'],
  ['exporta_pacientes','Baixar Excel de pacientes'],
  ['gerencia_pacientes','Editar e cancelar cadastros'],
  ['gerencia_prazos','Definir prazos'],
  ['cadastra_alunos','Cadastrar alunos e turmas'],
  ['gerencia_dependencias','Gerenciar dependências'],
  ['consulta_provas','Liberação de Provas'],
  ['exporta_provas','Baixar Excel de provas'],
  ['gerencia_rotacao','Rotação de macas'],
  ['sincroniza_alunos','Sincronizar alunos'],
  ['atualiza_cronograma','Atualizar cronograma'],
  ['importa_cronograma','Publicar cronograma'],
  ['consulta_auditoria','Log']
];
const picker=$('#usuarios-lista');
const items=$('#usuarios-itens');
const editor=$('#usuario-editor');
const permissions=$('#usuario-permissoes');
const password=$('#usuario-senha');
const exclude=$('#usuario-excluir');
let active=null;
let version=0;

function showPreview(){
  const enabled=capabilities.filter(([key])=>permissions.elements[key]?.checked);
  const labels=enabled.map(([,title])=>title);
  if(active?.gerencia_usuarios)labels.push('Usuários e permissões');
  $('#usuario-previa').replaceChildren(...(labels.length?labels:['Nenhuma função liberada']).map(title=>node('li',title)));
}

function showUser(account){
  active=account;
  editor.hidden=!account;
  exclude.hidden=!account||account.gerencia_usuarios;
  password.reset();
  $('#usuario-senha-painel').open=false;
  if(!account){
    $('#usuario-previa').replaceChildren(node('li','Selecione um usuário.'));
    return;
  }
  $('#usuario-nome').textContent=account.usuario;
  const fields=capabilities.map(([key,title])=>{
    const label=node('label',title);
    const control=node('input');
    control.type='checkbox';
    control.name=key;
    control.checked=account[key];
    control.disabled=account.gerencia_usuarios||
      (account.somente_teste&&['gerencia_prazos','consulta_auditoria','importa_cronograma','cadastra_alunos','gerencia_dependencias', 'gerencia_rotacao', 'consulta_provas', 'exporta_provas', 'sincroniza_alunos', 'atualiza_cronograma'].includes(key))||
      (account.papel!=='secretaria'&&['gerencia_pacientes','gerencia_prazos','cadastra_alunos','gerencia_dependencias', 'gerencia_rotacao', 'consulta_provas', 'exporta_provas', 'sincroniza_alunos'].includes(key));
    label.prepend(control);
    return label;
  });
  $('#usuario-opcoes').replaceChildren(...fields);
  $('#usuario-salvar').hidden=account.gerencia_usuarios;
  showPreview();
}

export async function carregarUsuarios(preferred=active?.usuario){
  const current=++version;
  try{
    const data=await api('/admin/usuarios');
    if(current!==version)return;
    items.replaceChildren(...data.map(account=>button(account.usuario,()=>{
      picker.open=false;
      showUser(account);
      $('#usuarios-lista summary').focus();
    })));
    showUser(data.find(account=>account.usuario===preferred)??null);
  }catch(error){if(current===version)message(error.message,true);}
}

permissions.addEventListener('change',event=>{
  if(event.target.name==='consulta_provas'&&!event.target.checked)permissions.elements.exporta_provas.checked=false;
  if(event.target.name==='exporta_provas'&&event.target.checked)permissions.elements.consulta_provas.checked=true;
  if(event.target.name==='consulta_pacientes'&&!event.target.checked)
    permissions.elements.gerencia_pacientes.checked=false;
  if(event.target.name==='gerencia_pacientes'&&event.target.checked)
    permissions.elements.consulta_pacientes.checked=true;
  showPreview();
});

bind($('#usuario-cadastro'),async data=>{
  const current=version;
  const created=await api('/admin/usuarios',{method:'POST',data});
  if(current!==version)return;
  $('#usuario-cadastro').reset();
  $('#usuario-cadastro-painel').open=false;
  picker.open=true;
  await carregarUsuarios(created.usuario);
  message('Usuário cadastrado. Selecione as permissões.');
});

bind(permissions,async()=>{
  if(!active||active.gerencia_usuarios)return;
  const user=active.usuario;
  const current=version;
  const data=Object.fromEntries(capabilities.map(([key])=>[key,permissions.elements[key].checked]));
  await api('/admin/usuarios/'+encodeURIComponent(user),{method:'PATCH',data});
  if(current!==version)return;
  await carregarUsuarios(active?.usuario);
  message('Permissões salvas.');
});

export function configurarTrocaSenha(onOwnReset){
  bind(password,async data=>{
    if(!active)return;
    if(data.senha!==data.confirmacao)throw new Error('As senhas precisam ser iguais.');
    const account=active;
    const current=version;
    await api('/admin/usuarios/'+encodeURIComponent(account.usuario)+'/senha',{method:'PATCH',data:{senha:data.senha}});
    if(current!==version)return;
    if(account.gerencia_usuarios){onOwnReset();return;}
    password.reset();
    $('#usuario-senha-painel').open=false;
    message('Senha alterada. As sessões anteriores foram encerradas.');
  });
}

exclude.addEventListener('click',async()=>{
  const account=active;
  if(!account||account.gerencia_usuarios||
     !confirm('Excluir '+account.usuario+'? A conta perderá o acesso imediatamente.'))return;
  const current=version;
  exclude.disabled=true;
  try{
    await api('/admin/usuarios/'+encodeURIComponent(account.usuario),{method:'DELETE'});
    if(current!==version)return;
    const preferred=active?.usuario===account.usuario?'':active?.usuario;
    picker.open=true;
    await carregarUsuarios(preferred);
    message('Usuário excluído. O acesso da conta foi encerrado.');
  }catch(error){
    if(current===version)message(error.message,true);
  }finally{exclude.disabled=false;}
});

export function limparUsuarios(){
  version++;
  items.replaceChildren();
  showUser(null);
  picker.open=true;
  $('#usuario-cadastro').reset();
  $('#usuario-cadastro-painel').open=false;
}
