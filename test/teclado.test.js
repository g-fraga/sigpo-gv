// Testes do terminal com teclado (ESP32): sobem uma "planilha" falsa, que responde como o Apps Script
// (com o redirecionamento do Google), e conferem se o site importa os registros e atualiza a presença.
// Uso: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHAVE = 'chave-de-teste';
const PORTA = 3990 + Math.floor(Math.random() * 9);
const BASE = `http://localhost:${PORTA}`;
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'sigpo-teclado-'));
let servidor; let falsa;

// ---- Planilha falsa -------------------------------------------------------------------------
const planilha = [];
let modo = 'normal';           // normal | login | chave
let ultimoDesde = null;
let respostaPendente = '';
const iso = (ms) => new Date(ms).toISOString();
function linha(dados) {
  const agora = Date.now();
  return { quando: iso(agora), nome: '', tipo: 'ENTRADA', resultado: 'OK', terminal: 'T-L08', recebido: iso(agora + 500), ...dados };
}

before(async () => {
  falsa = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://planilha');
    if (u.pathname === '/eco') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(respostaPendente); }
    if (u.pathname !== '/macros/s/TESTE/exec') { res.writeHead(404); return res.end(); }
    if (modo === 'login') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!DOCTYPE html><html><body>Fazer login</body></html>'); }
    const p = Object.fromEntries(u.searchParams);
    ultimoDesde = p.desde || null;
    if (p.acao !== 'registros') respostaPendente = 'SIGPO-GV no ar.';
    else if (modo === 'chave' || p.chave !== CHAVE) respostaPendente = JSON.stringify({ erro: 'chave' });
    else {
      const desde = Date.parse(p.desde || '') || 0;
      respostaPendente = JSON.stringify({ registros: planilha.filter((r) => Date.parse(r.recebido) > desde) });
    }
    // Como o Google: responde com um redirecionamento, e o conteúdo vem no endereço seguinte.
    res.writeHead(302, { Location: '/eco' });
    res.end();
  });
  await new Promise((ok) => falsa.listen(0, '127.0.0.1', ok));

  servidor = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env, PORT: String(PORTA), PASTA_DADOS: pasta, NODE_ENV: 'test', DATABASE_URL: '',
      PLANILHA_URL: `http://127.0.0.1:${falsa.address().port}/macros/s/TESTE/exec`, PLANILHA_CHAVE: CHAVE, PLANILHA_INTERVALO_SEG: '3600',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((ok, erro) => {
    const limite = setTimeout(() => erro(new Error('O servidor não subiu em 90 segundos.')), 90_000);
    servidor.stdout.on('data', (d) => { if (String(d).includes('SIGPO-GV Web em')) { clearTimeout(limite); ok(); } });
    servidor.on('exit', (c) => erro(new Error('O servidor parou com código ' + c)));
  });
  // Espera a primeira busca automática (feita quando o servidor sobe) terminar.
  const admin = await entrar('admin@sigpo.demo');
  for (let i = 0; i < 50; i++) {
    const t = await (await admin('/api/painel/teclado')).json();
    if (t.ultima_busca_seg !== null) break;
    await new Promise((ok) => setTimeout(ok, 200));
  }
}, { timeout: 110_000 });

after(() => {
  servidor?.kill();
  falsa?.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

async function entrar(email) {
  const r = await fetch(BASE + '/api/auth/entrar', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, senha: 'demo1234' }),
  });
  assert.equal(r.status, 200, `login de ${email}`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return (caminho, opcoes = {}) => fetch(BASE + caminho, {
    redirect: 'manual', ...opcoes, headers: { Cookie: cookie, 'Content-Type': 'application/json', ...(opcoes.headers || {}) },
  });
}
const buscar = (chamar) => chamar('/api/painel/teclado/buscar', { method: 'POST', body: '{}' });
async function situacaoNoPinheirinho(chamar, codigo) {
  const v = await (await chamar('/api/painel/visao')).json();
  const posto = v.postos.find((p) => p.nome === 'Posto Pinheirinho' && p.praia === 'Joaquina');
  return { posto, pessoa: posto.pessoas.find((p) => p.codigo === codigo), alertas: v.alertas };
}

test('o painel mostra o terminal com teclado ligado à planilha', async () => {
  const admin = await entrar('admin@sigpo.demo');
  const t = await (await admin('/api/painel/teclado')).json();
  assert.equal(t.configurado, true);
  assert.equal(t.erro, null);
  assert.equal(t.hoje, 0);
  assert.deepEqual(t.ultimos, []);
});

test('importa os registros do teclado e atualiza a presença', async () => {
  const admin = await entrar('admin@sigpo.demo');
  const antes = await situacaoNoPinheirinho(admin, 'GV 0388');
  assert.equal(antes.pessoa.chave, 'pendentes', 'no cenário da demonstração, o GV 0388 começa pendente');

  const agora = Date.now();
  planilha.push(
    linha({ usuario: '0388', nome: 'Thiago', quando: iso(agora - 5000), codigo: 'A1B2C3D4' }),
    linha({ usuario: '0417', nome: 'Rafael', resultado: 'NEGADO', codigo: 'B1B2C3D4' }),
    linha({ usuario: '0001', nome: 'Gustavo', codigo: 'C1B2C3D4' }),                           // não existe no site
    linha({ usuario: '0000', nome: 'Teste do editor', terminal: 'Apps Script', codigo: 'D1B2C3D4' }), // linha de teste
    linha({ usuario: '9999', resultado: 'NEGADO', terminal: 'Posto 01', codigo: 'E1B2C3D4' }), // número e terminal desconhecidos
    linha({ usuario: '0388', nome: 'Thiago', quando: iso(agora - 5000), codigo: 'a1b2c3d4' }), // reenvio do primeiro
  );

  const r = await buscar(admin);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).mensagem, '2 registros novos vieram da planilha.');

  const t = await (await admin('/api/painel/teclado')).json();
  assert.equal(t.hoje, 2);
  assert.equal(t.ultimos.length, 2);
  assert.ok(t.avisos.some((a) => a.includes('0001')), 'avisa que o número 0001 não é de um guarda-vidas do site');
  assert.ok(!t.avisos.some((a) => a.includes('0000') || a.includes('9999')), 'linha de teste e tentativa sem posto não geram aviso');

  const depois = await situacaoNoPinheirinho(admin, 'GV 0388');
  assert.equal(depois.pessoa.chave, 'presentes', 'o GV 0388 passa a estar no posto');
  assert.equal(depois.posto.presentes, antes.posto.presentes + 1);
  assert.ok(depois.alertas.some((a) => a.titulo === 'Tentativa negada no teclado' && a.gv_codigo === 'GV 0417'), 'senha errada vira alerta');

  const lista = await (await admin('/api/painel/registros?origem=teclado')).json();
  assert.equal(lista.registros.length, 2);
  assert.ok(lista.registros.every((x) => x.origem === 'teclado'));
  assert.ok(lista.registros.some((x) => x.gv_codigo === 'GV 0417' && x.situacao === 'negado' && x.tipo === 'negada'));
});

test('buscar de novo não repete registros e pede só o que é recente', async () => {
  const admin = await entrar('admin@sigpo.demo');
  const r = await buscar(admin);
  assert.equal((await r.json()).mensagem, 'Nenhum registro novo na planilha.');
  assert.ok(ultimoDesde, 'a busca informa à planilha desde quando quer os registros');
  const t = await (await admin('/api/painel/teclado')).json();
  assert.equal(t.hoje, 2);
});

test('saída pelo teclado encerra o turno', async () => {
  const admin = await entrar('admin@sigpo.demo');
  planilha.push(linha({ usuario: '0388', nome: 'Thiago', tipo: 'SAÍDA', quando: iso(Date.now() + 1000), recebido: iso(Date.now() + 1500), codigo: 'F1F2F3F4' }));
  await new Promise((ok) => setTimeout(ok, 1600));
  assert.equal((await (await buscar(admin)).json()).mensagem, '1 registro novo veio da planilha.');
  const { pessoa } = await situacaoNoPinheirinho(admin, 'GV 0388');
  assert.equal(pessoa.chave, 'sairam');
});

test('erros da planilha aparecem no painel com a causa', async () => {
  const admin = await entrar('admin@sigpo.demo');
  modo = 'login';
  let r = await buscar(admin);
  assert.equal(r.status, 502);
  assert.match((await r.json()).erro, /Qualquer pessoa/);
  assert.match((await (await admin('/api/painel/teclado')).json()).erro, /Qualquer pessoa/);

  modo = 'chave';
  r = await buscar(admin);
  assert.equal(r.status, 502);
  assert.match((await r.json()).erro, /PLANILHA_CHAVE/);

  modo = 'normal';
  r = await buscar(admin);
  assert.equal(r.status, 200);
  assert.equal((await (await admin('/api/painel/teclado')).json()).erro, null);
});

test('supervisão vê só os registros do teclado da própria região', async () => {
  const admin = await entrar('admin@sigpo.demo');
  const sup = await entrar('supervisor@sigpo.demo');
  // Um registro num terminal do Norte da Ilha (T-N01).
  planilha.push(linha({ usuario: '0417', nome: 'Rafael', terminal: 'T-N01', quando: iso(Date.now() + 2000), recebido: iso(Date.now() + 2500), codigo: '0A0B0C0D' }));
  await new Promise((ok) => setTimeout(ok, 2600));
  await buscar(admin);
  const todos = await (await admin('/api/painel/teclado')).json();
  const daRegiao = await (await sup('/api/painel/teclado')).json();
  assert.ok(todos.ultimos.some((x) => x.regiao_id === 'N'));
  assert.ok(daRegiao.ultimos.length > 0 && daRegiao.ultimos.every((x) => x.regiao_id === 'L'));
});

test('registro de um dia anterior entra no histórico com a data real', async () => {
  const admin = await entrar('admin@sigpo.demo');
  const ontem = Date.now() - 26 * 3600 * 1000;
  planilha.push(linha({ usuario: '0417', nome: 'Rafael', tipo: 'SAÍDA', quando: iso(ontem), recebido: iso(Date.now() + 3000), codigo: '0E0E0E0E' }));
  await new Promise((ok) => setTimeout(ok, 3100));
  assert.equal((await (await buscar(admin)).json()).mensagem, '1 registro novo veio da planilha.');
  const t = await (await admin('/api/painel/teclado')).json();
  const antigo = t.ultimos.find((x) => x.data !== t.data_hoje);
  assert.ok(antigo, 'o registro aparece com a data de ontem');
  assert.equal(antigo.data, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ontem)));
  const { pessoa } = await situacaoNoPinheirinho(admin, 'GV 0417');
  assert.notEqual(pessoa.chave, 'sairam', 'uma saída de ontem não muda a situação de hoje');
});

test('sem login, ou como guarda-vidas, não se acessa o terminal com teclado', async () => {
  assert.equal((await fetch(BASE + '/api/painel/teclado')).status, 401);
  assert.equal((await fetch(BASE + '/api/painel/teclado/buscar', { method: 'POST' })).status, 401);
  const gv = await entrar('gv0417@sigpo.demo');
  assert.equal((await gv('/api/painel/teclado')).status, 403);
  assert.equal((await buscar(gv)).status, 403);
});
