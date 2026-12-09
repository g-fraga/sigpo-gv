// Testes da rota do terminal (ESP32): chave, senha, bloqueio, entrada/saída, repetição e fila sem internet.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { prepararDados, iniciarServidor, cliente, SENHAS, HOJE } from './ajudante.js';
import { paraMs } from '../server/dados/tempo.js';

const CHAVE = 'chave-do-terminal-de-teste';
let srv; let memoria;
before(async () => { process.env.TERMINAL_CHAVE = CHAVE; srv = await iniciarServidor(); });
after(async () => { delete process.env.TERMINAL_CHAVE; await srv?.fechar(); });
beforeEach(() => { ({ memoria } = prepararDados()); });

const enviar = (corpo, chave = CHAVE, caminho = '/api/terminal/registrar') => cliente(srv.base).pedir(caminho, { metodo: 'POST', corpo, cabecalhos: chave ? { 'X-Terminal-Chave': chave } : {} });
const registrar = (extra = {}) => enviar({ posto: 'L07', usuario: '0417', senha: SENHAS.gv, ...extra });

describe('terminal', () => {
  test('sem a chave certa não registra nada', async () => {
    assert.equal((await enviar({ posto: 'L07', usuario: '0417', senha: SENHAS.gv }, 'errada')).status, 401);
    assert.equal((await enviar({ posto: 'L07', usuario: '0417', senha: SENHAS.gv }, null)).status, 401);
    assert.equal(memoria.abas.registros.linhas.length, 0);
  });

  test('sem TERMINAL_CHAVE no servidor, a rota fica desligada', async () => {
    delete process.env.TERMINAL_CHAVE;
    try { assert.equal((await registrar()).json.erro, 'desligado'); } finally { process.env.TERMINAL_CHAVE = CHAVE; }
  });

  test('posto desconhecido é recusado', async () => {
    assert.equal((await registrar({ posto: 'X99' })).status, 400);
  });

  test('senha errada: 401 sem gravar; 5 erros bloqueiam o usuário por 15 minutos', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await registrar({ senha: '000000' })).status, 401);
    const bloqueado = await registrar();
    assert.equal(bloqueado.status, 429);
    assert.equal(bloqueado.json.mensagem, 'Aguarde 15 min');
    assert.equal(memoria.abas.registros.linhas.length, 0);
  });

  test('usuário inativo não registra presença', async () => {
    const r = await enviar({ posto: 'N15', usuario: '0500', senha: SENHAS.gv });
    assert.deepEqual([r.status, r.json.erro], [403, 'inativo']);
  });

  test('primeiro registro do dia é entrada, o seguinte é saída; a senha não vai para a planilha', async () => {
    const r1 = await registrar();
    assert.deepEqual([r1.status, r1.json.tipo, r1.json.hora, r1.json.nome, r1.json.mensagem], [201, 'entrada', '10:30', 'Rita', 'ENTRADA 10:30']);
    // Dois minutos depois, sai.
    const { definirRelogio } = await import('../server/dados/tempo.js');
    definirRelogio(() => paraMs(`${HOJE} 10:32:00`));
    const r2 = await registrar();
    assert.deepEqual([r2.status, r2.json.tipo], [201, 'saida']);
    const linhas = memoria.abas.registros.linhas;
    assert.deepEqual(linhas.map((l) => [l[0], l[1], l[2], l[3], l[4]]), [[`${HOJE} 10:30:00`, '0417', 'L07', 'entrada', 'terminal'], [`${HOJE} 10:32:00`, '0417', 'L07', 'saída', 'terminal']]);
    assert.ok(!JSON.stringify(memoria.abas).includes(SENHAS.gv));
  });

  test('mesma pessoa de novo em menos de 1 minuto: devolve o registro anterior, sem criar outro', async () => {
    await registrar();
    const r = await registrar();
    assert.deepEqual([r.status, r.json.repetido, r.json.mensagem], [200, true, 'JA FEITO 10:30']);
    assert.equal(memoria.abas.registros.linhas.length, 1);
  });

  test('reenvio com o mesmo id (fila do terminal): não duplica', async () => {
    await registrar({ id: 'a1b2c3d4' });
    const { definirRelogio } = await import('../server/dados/tempo.js');
    definirRelogio(() => paraMs(`${HOJE} 10:40:00`));
    const r = await registrar({ id: 'A1B2C3D4' });
    assert.deepEqual([r.status, r.json.repetido], [200, true]);
    assert.equal(memoria.abas.registros.linhas.length, 1);
    assert.equal(memoria.abas.registros.linhas[0][6], 'TA1B2C3D4');
  });

  test('registro guardado sem internet chega depois com o horário em que foi feito', async () => {
    const quando = Math.floor(paraMs(`${HOJE} 08:05:00`) / 1000); // epoch em segundos, como o ESP32 manda
    const r = await registrar({ quando, id: '0badc0de' });
    assert.deepEqual([r.status, r.json.hora, r.json.atrasado], [201, '08:05', true]);
    assert.equal(memoria.abas.registros.linhas[0][0], `${HOJE} 08:05:00`);
  });

  test('horário no futuro ou velho demais é trocado pelo horário do servidor', async () => {
    const futuro = Math.floor(paraMs(`${HOJE} 12:00:00`) / 1000);
    assert.equal((await registrar({ quando: futuro })).json.hora, '10:30');
  });

  test('ping registra o contato e devolve a hora (o painel mostra o terminal como ligado)', async () => {
    const r = await enviar({ posto: 'L07', versao: '2.0' }, CHAVE, '/api/terminal/ping');
    assert.equal(r.status, 200);
    assert.equal(r.json.epoch, Math.floor(paraMs(`${HOJE} 10:30:00`) / 1000));
    const publico = await cliente(srv.base).pedir('/api/publico/situacao');
    const l07 = publico.json.postos.find((p) => p.id === 'L07');
    assert.deepEqual([l07.status, l07.atualizado], ['sem_efetivo', '10:30']);
  });
});
