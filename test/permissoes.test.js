// Testes de login e permissões: cada perfil só vê e altera o que pode. Tudo pelo HTTP, como o navegador.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { prepararDados, iniciarServidor, cliente, SENHAS, HOJE } from './ajudante.js';

let srv;
before(async () => { srv = await iniciarServidor(); });
after(async () => { await srv?.fechar(); });

const ENTRADA_RITA = [`${HOJE} 08:02:00`, '0417', 'L07', 'entrada', 'terminal', '', 'T1', '', ''];
const ENTRADA_TIAGO = [`${HOJE} 08:03:00`, '0388', 'L07', 'entrada', 'terminal', '', 'T2', '', ''];

describe('login', () => {
  beforeEach(() => prepararDados());

  test('entra com usuário e senha certos; senha errada e usuário inexistente dão a mesma mensagem', async () => {
    const c = cliente(srv.base);
    const errada = await c.entrar('admin', 'errada');
    const inexistente = await c.entrar('ninguem', 'errada');
    assert.equal(errada.status, 401);
    assert.equal(errada.json.erro, inexistente.json.erro);
    const ok = await c.entrar('admin', SENHAS.admin);
    assert.equal(ok.status, 200);
    assert.equal((await c.pedir('/api/auth/eu')).json.perfil, 'admin');
  });

  test('usuário digitado sem o zero à esquerda (388) entra como 0388', async () => {
    const c = cliente(srv.base);
    assert.equal((await c.entrar('388', SENHAS.gv)).status, 200);
    assert.equal((await c.pedir('/api/auth/eu')).json.usuario, '0388');
  });

  test('usuário inativo (ativo = não) não entra', async () => {
    assert.equal((await cliente(srv.base).entrar('0500', SENHAS.gv)).status, 401);
  });

  test('desativado na planilha com a sessão aberta: perde o acesso na próxima chamada', async () => {
    const { memoria } = prepararDados();
    const c = cliente(srv.base);
    await c.entrar('0417', SENHAS.gv);
    assert.equal((await c.pedir('/api/gv/inicio')).status, 200);
    memoria.abas.usuarios.linhas.find((l) => l[0] === '0417')[5] = 'não';
    assert.equal((await c.pedir('/api/gv/inicio')).status, 401);
  });

  test('5 senhas erradas para o mesmo usuário bloqueiam por 15 minutos', async () => {
    const c = cliente(srv.base);
    for (let i = 0; i < 5; i++) assert.equal((await c.entrar('super', 'errada')).status, 401);
    const bloqueado = await c.entrar('super', SENHAS.super);
    assert.equal(bloqueado.status, 429);
  });

  test('o cookie de sessão é httpOnly e não guarda a senha', async () => {
    const resp = await fetch(srv.base + '/api/auth/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'admin', senha: SENHAS.admin }) });
    const cookies = resp.headers.getSetCookie().join(' ');
    assert.match(cookies, /httponly/i);
    assert.doesNotMatch(Buffer.from(cookies.split('sigpo=')[1].split(';')[0], 'base64').toString(), new RegExp(SENHAS.admin));
  });
});

describe('permissões por perfil', () => {
  beforeEach(() => prepararDados({ registros: [ENTRADA_RITA, ENTRADA_TIAGO], escalas: [[HOJE, 'L07', '0417', '2'], [HOJE, 'L07', '0388', '2']] }));

  test('sem login: APIs da equipe respondem 401 e as páginas levam ao login', async () => {
    const c = cliente(srv.base);
    for (const rota of ['/api/admin/usuarios', '/api/painel/registros', '/api/gv/inicio', '/api/admin/sistema']) assert.equal((await c.pedir(rota)).status, 401, rota);
    const pagina = await c.pedir('/painel/usuarios');
    assert.equal(pagina.status, 302);
    assert.equal(pagina.local, '/entrar');
  });

  test('público vê números, nunca nomes nem usuários', async () => {
    const r = await cliente(srv.base).pedir('/api/publico/situacao');
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.texto, /Rita|Tiago|0417|0388|pessoas/);
    assert.equal(r.json.postos.find((p) => p.id === 'L07').presentes, 2);
  });

  test('supervisão: vê registros e alertas, mas não Pessoas e acessos nem a planilha', async () => {
    const c = cliente(srv.base);
    await c.entrar('super', SENHAS.super);
    assert.equal((await c.pedir('/api/painel/registros')).status, 200);
    assert.equal((await c.pedir('/api/painel/alertas')).status, 200);
    assert.equal((await c.pedir('/api/admin/usuarios')).status, 403);
    assert.equal((await c.pedir('/api/admin/sistema')).status, 403);
    assert.equal((await c.pedir('/painel/usuarios')).status, 403);
  });

  test('guarda-vidas: só os próprios registros; sem acesso a painel, admin e registros dos outros', async () => {
    const c = cliente(srv.base);
    await c.entrar('0417', SENHAS.gv);
    const meus = await c.pedir('/api/gv/registros');
    assert.deepEqual(meus.json.registros.map((r) => r.id), ['T1']);
    assert.equal((await c.pedir('/api/painel/registros')).status, 403);
    assert.equal((await c.pedir('/api/admin/usuarios')).status, 403);
    // Pedir revisão de um registro de outra pessoa não funciona.
    const outro = await c.pedir('/api/gv/revisoes', { metodo: 'POST', corpo: { motivo: 'horario', registro_id: 'T2', hora: '08:00', justificativa: 'Este registro não é meu, teste de permissão.' } });
    assert.equal(outro.status, 404);
  });

  test('administração cria acesso: senha vira hash bcrypt na planilha; usuário repetido é recusado', async () => {
    const { memoria } = prepararDados();
    const c = cliente(srv.base);
    await c.entrar('admin', SENHAS.admin);
    const novo = await c.pedir('/api/admin/usuarios', { metodo: 'POST', corpo: { usuario: '0601', nome: 'Nova Pessoa', perfil: 'guarda_vidas', posto_padrao: 'N15', senha: '987654' } });
    assert.equal(novo.status, 201, novo.texto);
    const linha = memoria.abas.usuarios.linhas.find((l) => l[0] === '0601');
    assert.match(linha[4], /^\$2[aby]\$10\$/);
    assert.ok(!linha.includes('987654'));
    assert.equal(linha[2], 'guarda-vidas');
    const repetido = await c.pedir('/api/admin/usuarios', { metodo: 'POST', corpo: { usuario: '0601', nome: 'Outra', perfil: 'guarda_vidas', posto_padrao: 'N15', senha: '987654' } });
    assert.equal(repetido.status, 409);
    // Regras de senha: guarda-vidas só números (teclado); administração pelo menos 8 caracteres.
    const curta = await c.pedir('/api/admin/usuarios', { metodo: 'POST', corpo: { usuario: '0602', nome: 'X', perfil: 'guarda_vidas', posto_padrao: 'N15', senha: 'abc123' } });
    assert.equal(curta.status, 400);
    // O novo guarda-vidas entra com a senha definida.
    assert.equal((await cliente(srv.base).entrar('0601', '987654')).status, 200);
  });

  test('administração não pode desativar a si mesma', async () => {
    const c = cliente(srv.base);
    await c.entrar('admin', SENHAS.admin);
    assert.equal((await c.pedir('/api/admin/usuarios/admin/ativo', { metodo: 'POST', corpo: { ativo: false } })).status, 400);
    assert.equal((await c.pedir('/api/admin/usuarios/0417/ativo', { metodo: 'POST', corpo: { ativo: false } })).status, 200);
    assert.equal((await cliente(srv.base).entrar('0417', SENHAS.gv)).status, 401);
  });
});

describe('correções e pedidos de revisão', () => {
  test('correção cria linha nova com justificativa e autor; a original continua', async () => {
    const { memoria } = prepararDados({ registros: [ENTRADA_RITA] });
    const c = cliente(srv.base);
    await c.entrar('super', SENHAS.super);
    const sem = await c.pedir('/api/painel/registros/T1/correcao', { metodo: 'POST', corpo: { acao: 'corrigir', hora: '08:30', justificativa: 'curta' } });
    assert.equal(sem.status, 400);
    const ok = await c.pedir('/api/painel/registros/T1/correcao', { metodo: 'POST', corpo: { acao: 'corrigir', hora: '08:30', justificativa: 'Horário conferido com o rádio do posto.' } });
    assert.equal(ok.status, 201);
    const linhas = memoria.abas.registros.linhas;
    assert.equal(linhas.length, 2);
    assert.deepEqual([linhas[1][3], linhas[1][4], linhas[1][7], linhas[1][8]], ['entrada', 'correção', 'T1', 'super']);
    const lista = (await c.pedir('/api/painel/registros')).json.registros;
    assert.equal(lista.find((r) => r.id === 'T1').situacao, 'corrigido');
    // Corrigir de novo o mesmo original é recusado.
    assert.equal((await c.pedir('/api/painel/registros/T1/correcao', { metodo: 'POST', corpo: { acao: 'anular', justificativa: 'Segunda correção do mesmo registro.' } })).status, 409);
  });

  test('guarda-vidas pede revisão; supervisão aceita e a correção entra na planilha', async () => {
    const { memoria } = prepararDados({ registros: [ENTRADA_RITA] });
    const gv = cliente(srv.base);
    await gv.entrar('0417', SENHAS.gv);
    const pedido = await gv.pedir('/api/gv/revisoes', { metodo: 'POST', corpo: { motivo: 'horario', registro_id: 'T1', hora: '07:58', justificativa: 'Cheguei antes, o terminal demorou a responder.' } });
    assert.equal(pedido.status, 201, pedido.texto);
    const sup = cliente(srv.base);
    await sup.entrar('super', SENHAS.super);
    const r = await sup.pedir(`/api/painel/revisoes/${pedido.json.id}/resposta`, { metodo: 'POST', corpo: { decisao: 'aceito', resposta: 'Confirmado com o colega do posto.' } });
    assert.equal(r.status, 200, r.texto);
    assert.equal(memoria.abas.pedidos.linhas[0][9], 'aceito');
    assert.equal(memoria.abas.registros.linhas.at(-1)[0], `${HOJE} 07:58:00`);
    assert.equal((await gv.pedir('/api/gv/revisoes')).json.pedidos[0].situacao, 'aceito');
  });
});

describe('primeiro acesso', () => {
  test('só funciona com o código e enquanto não existe administrador', async () => {
    process.env.PRIMEIRO_ACESSO_CODIGO = 'codigo-de-teste';
    try {
      const { memoria } = prepararDados();
      memoria.abas.usuarios.linhas = memoria.abas.usuarios.linhas.filter((l) => l[2] !== 'admin');
      const c = cliente(srv.base);
      const corpo = { codigo: 'errado', nome: 'Gustavo Teste', usuario: 'gustavo', senha: 'senha-forte-1', confirmacao: 'senha-forte-1' };
      assert.equal((await c.pedir('/api/primeiro-acesso', { metodo: 'POST', corpo })).status, 401);
      assert.equal((await c.pedir('/api/primeiro-acesso', { metodo: 'POST', corpo: { ...corpo, codigo: 'codigo-de-teste' } })).status, 201);
      assert.equal((await c.pedir('/api/primeiro-acesso')).json.disponivel, false);
      assert.equal((await c.pedir('/api/primeiro-acesso', { metodo: 'POST', corpo: { ...corpo, codigo: 'codigo-de-teste', usuario: 'outro' } })).status, 410);
      assert.equal((await c.entrar('gustavo', 'senha-forte-1')).status, 200);
    } finally { delete process.env.PRIMEIRO_ACESSO_CODIGO; }
  });
});

describe('páginas públicas', () => {
  beforeEach(() => prepararDados());
  test('balneabilidade, praia, sitemap e robots respondem; página de praia inexistente dá 404', async () => {
    const c = cliente(srv.base);
    const agua = await c.pedir('/balneabilidade');
    assert.equal(agua.status, 200);
    assert.match(agua.texto, /Fonte oficial: <a href="https:\/\/balneabilidade.ima.sc.gov.br\/">Instituto do Meio Ambiente de Santa Catarina \(IMA\)<\/a>/);
    assert.match(agua.texto, /application\/ld\+json/);
    const praia = await c.pedir('/praias/joaquina');
    assert.match(praia.texto, /Guarda-vidas no posto agora/);
    assert.match(praia.texto, /Balneabilidade \(IMA\)/);
    assert.equal((await c.pedir('/praias/nao-existe')).status, 404);
    assert.match((await c.pedir('/sitemap.xml')).texto, /\/praias\/joaquina/);
    assert.match((await c.pedir('/robots.txt')).texto, /Disallow: \/painel/);
    assert.match((await c.pedir('/')).texto, /Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina/);
  });
});
