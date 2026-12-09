// Testes da leitura da planilha (valores digitados à mão) e das regras de presença.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normUsuario, normData, normDataHora, normSimNao, normTipo, normNumero, normPerfil, chaveCabecalho } from '../server/dados/normalizar.js';
import { criarMemoria } from '../server/dados/memoria.js';
import { criarRepositorio, lerRegistros } from '../server/dados/repositorio.js';
import { mesclarPostos } from '../server/dados/catalogo.js';
import { situacaoDosPostos, registrosEfetivos } from '../server/regras/presenca.js';
import { agora, paraMs } from '../server/dados/tempo.js';
import { registrarContato, limparContatos } from '../server/regras/terminais.js';
import { letraColuna } from '../server/dados/planilha.js';
import { planilhaDeTeste, HOJE } from './ajudante.js';

describe('valores digitados na planilha', () => {
  test('usuário: zero à esquerda perdido pelo Google volta (388 → 0388)', () => {
    assert.equal(normUsuario('388'), '0388');
    assert.equal(normUsuario(' 0417 '), '0417');
    assert.equal(normUsuario('Admin'), 'admin');
    assert.equal(normUsuario('12345'), '12345');
  });

  test('datas em vários formatos', () => {
    assert.equal(normData('2026-12-09'), '2026-12-09');
    assert.equal(normData('09/12/2026'), '2026-12-09');
    assert.equal(normData('9/12/26'), '2026-12-09');
    assert.equal(normData('46365'), '2026-12-09'); // número de série do Google Planilhas
    assert.equal(normData('31/02/2026'), null);
    assert.equal(normData('ontem'), null);
  });

  test('data e hora: formato da planilha, ISO com fuso e número de série', () => {
    assert.equal(normDataHora('2026-12-09 08:05'), '2026-12-09 08:05:00');
    assert.equal(normDataHora('09/12/2026 8:05:30'), '2026-12-09 08:05:30');
    assert.equal(normDataHora('2026-12-09T11:05:00Z'), '2026-12-09 08:05:00'); // UTC → Florianópolis
    assert.equal(normDataHora('46365.5'), '2026-12-09 12:00:00');
    assert.equal(normDataHora('2026-12-09 25:00'), null);
  });

  test('sim/não, tipo, perfil, números com vírgula e nomes de coluna', () => {
    assert.equal(normSimNao('Sim'), true);
    assert.equal(normSimNao('NÃO'), false);
    assert.equal(normSimNao(''), true); // célula vazia em "ativo" = ativo
    assert.equal(normTipo('Saída'), 'saida');
    assert.equal(normTipo('ENTRADA'), 'entrada');
    assert.equal(normTipo('anulação'), 'anulacao');
    assert.equal(normPerfil('Guarda-vidas'), 'guarda_vidas');
    assert.equal(normPerfil('qualquer'), null);
    assert.equal(normNumero('-27,629'), -27.629);
    assert.equal(chaveCabecalho('Data Hora'), 'data_hora');
    assert.equal(chaveCabecalho('posto_padrão'), 'posto_padrao');
    assert.equal(letraColuna(27), 'AA');
  });
});

describe('repositório', () => {
  test('colunas fora de ordem e linhas inválidas: lê o que dá e avisa', async () => {
    const memoria = criarMemoria({
      registros: {
        cabecalho: ['Tipo', 'Usuário', 'Data Hora', 'Posto', 'Origem', 'coluna extra'],
        linhas: [['Entrada', '417', '09/12/2026 08:01', 'l07', 'terminal', 'x'], ['', '', '', '', '', ''], ['talvez', '0417', '2026-12-09 09:00', 'L07', '', '']],
      },
    });
    const repo = criarRepositorio(memoria, { ttl: 0 });
    const s = await repo.obter();
    assert.equal(s.registros.length, 1);
    assert.deepEqual([s.registros[0].usuario, s.registros[0].posto, s.registros[0].tipo, s.registros[0].id], ['0417', 'L07', 'entrada', 'L2']);
    assert.match(repo.estado().avisos.join(' '), /1 linha\(s\) da aba registros/);
  });

  test('usuário repetido na aba: vale a primeira linha e o painel avisa', async () => {
    const repo = criarRepositorio(planilhaDeTeste({ usuariosExtras: [['0417', 'Cópia', 'admin', '', 'x', 'sim', '']] }), { ttl: 0 });
    const s = await repo.obter();
    assert.equal(s.usuarios.find((u) => u.usuario === '0417').perfil, 'guarda_vidas');
    assert.match(repo.estado().avisos.join(' '), /0417 aparece mais de uma vez/);
  });

  test('anexar registro grava a linha na ordem das colunas da planilha e já aparece no cache', async () => {
    const memoria = criarMemoria({ registros: { cabecalho: ['id', 'data_hora', 'usuario', 'tipo', 'posto', 'origem'], linhas: [] } });
    const repo = criarRepositorio(memoria, { ttl: 60_000 });
    await repo.obter();
    await repo.anexarRegistro({ data_hora: '2026-12-09 08:00:00', usuario: '0417', posto: 'L07', tipo: 'saida', origem: 'terminal', id: 'TABC' });
    assert.deepEqual(memoria.abas.registros.linhas[0], ['TABC', '2026-12-09 08:00:00', '0417', 'saída', 'L07', 'terminal']);
    assert.equal((await repo.obter()).registros.length, 1);
  });

  test('trocar a escala de um posto num dia apaga só aquele dia/posto', async () => {
    const memoria = planilhaDeTeste({ escalas: [[HOJE, 'L07', '0417', '2'], [HOJE, 'L07', '0388', '2'], [HOJE, 'N15', '0500', '1'], ['2026-12-10', 'L07', '0417', '2']] });
    const repo = criarRepositorio(memoria, { ttl: 0 });
    await repo.substituirEscala(HOJE, 'L07', [{ usuario: '0388', previsto: 3 }]);
    assert.deepEqual(memoria.abas.escalas.linhas, [[HOJE, 'N15', '0500', '1'], ['2026-12-10', 'L07', '0417', '2'], [HOJE, 'L07', '0388', '3']]);
  });

  test('aba postos sobrescreve posição, nome e conferido do catálogo', () => {
    const postos = mesclarPostos([{ codigo: 'l07', praia: 'joaquina', nome: 'Posto Central Novo', latitude: '-27,6291', longitude: '-48,4491', conferido: 'sim', hora_inicio: '07:30' }]);
    const p = postos.find((x) => x.codigo === 'L07');
    assert.deepEqual([p.nome, p.latitude, p.conferido, p.hora_inicio, p.hora_fim], ['Posto Central Novo', -27.6291, true, '07:30', '19:00']);
    assert.equal(postos.length, 42);
  });
});

describe('presença', () => {
  const linha = (hora, usuario, posto, tipo, origem = 'terminal', id = '', corrige = '') => [`${HOJE} ${hora}:00`, usuario, posto, tipo, origem, '', id, corrige, ''];
  const situacao = async (dados, hora = '10:30') => {
    const repo = criarRepositorio(planilhaDeTeste(dados), { ttl: 0 });
    return situacaoDosPostos(await repo.obter(), { agora: agora(paraMs(`${HOJE} ${hora}:00`)) });
  };

  test('posto sem nenhuma informação hoje fica "sem atualização", nunca "sem guarda-vidas"', async () => {
    limparContatos();
    const { postos } = await situacao({});
    const p = postos.find((x) => x.codigo === 'L07');
    assert.deepEqual([p.status, p.sem_informacao, p.presentes], ['sem_atualizacao', true, 0]);
  });

  test('terminal ligado e ninguém registrado: "sem guarda-vidas"; um de dois: "reduzido"; dois: "completo"', async () => {
    limparContatos();
    registrarContato('L07', paraMs(`${HOJE} 10:25:00`));
    const escalas = [[HOJE, 'L07', '0417', '2'], [HOJE, 'L07', '0388', '2']];
    assert.equal((await situacao({ escalas })).postos.find((x) => x.codigo === 'L07').status, 'sem_efetivo');
    const um = (await situacao({ escalas, registros: [linha('08:02', '0417', 'L07', 'entrada')] })).postos.find((x) => x.codigo === 'L07');
    assert.deepEqual([um.status, um.presentes, um.previsto, um.pendentes], ['reduzido', 1, 2, 1]);
    const dois = (await situacao({ escalas, registros: [linha('08:02', '0417', 'L07', 'entrada'), linha('08:03', '388', 'L07', 'entrada')] })).postos.find((x) => x.codigo === 'L07');
    assert.equal(dois.status, 'completo');
  });

  test('terminal que parou de responder há mais de 15 min: "sem atualização" com o horário do último contato', async () => {
    limparContatos();
    registrarContato('L07', paraMs(`${HOJE} 09:40:00`));
    const p = (await situacao({ registros: [linha('08:02', '0417', 'L07', 'entrada')] })).postos.find((x) => x.codigo === 'L07');
    assert.deepEqual([p.status, p.sem_sinal, p.atualizado], ['sem_atualizacao', true, '09:40']);
  });

  test('saída tira a pessoa do posto; correção substitui e anulação cancela o registro', async () => {
    limparContatos();
    const registros = [
      linha('08:00', '0417', 'L07', 'entrada', 'terminal', 'A'),
      linha('08:10', '0388', 'L07', 'entrada', 'terminal', 'B'),
      linha('09:00', '0388', 'L07', 'saída', 'terminal', 'C'),
      linha('08:00', '0417', 'L08', 'entrada', 'correção', 'D', 'A'), // estava no posto errado
      linha('09:00', '0388', 'L07', 'anulação', 'correção', 'E', 'C'), // saída digitada por engano
    ];
    const efetivos = registrosEfetivos(lerRegistros({ cabecalho: ['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa', 'id', 'corrige', 'autor'], linhas: registros }));
    assert.deepEqual(efetivos.map((r) => r.id), ['D', 'B']);
    const { postos } = await situacao({ registros });
    assert.equal(postos.find((x) => x.codigo === 'L07').presentes, 1);
    assert.equal(postos.find((x) => x.codigo === 'L08').presentes, 1);
  });

  test('antes da abertura o posto está "fora do horário" e ninguém fica pendente', async () => {
    const { postos } = await situacao({ escalas: [[HOJE, 'L07', '0417', '1']] }, '07:30');
    const p = postos.find((x) => x.codigo === 'L07');
    assert.deepEqual([p.status, p.pendentes, p.aguardando], ['fechado', 0, 1]);
  });
});
