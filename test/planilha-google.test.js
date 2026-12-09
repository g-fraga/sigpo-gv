// Testa a versão do Google (planilha.js) com um cliente falso que imita a API do Google Sheets:
// confere as chamadas (abas criadas, cabeçalhos, escrita RAW, troca de linhas) sem precisar de internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBackendPlanilha, lerCredenciais } from '../server/dados/planilha.js';
import { criarRepositorio } from '../server/dados/repositorio.js';

// Planilha falsa: abas com valores formatados como o Google devolve numa conta em português.
function clienteFalso(abasIniciais) {
  const abas = new Map(Object.entries(abasIniciais).map(([t, v], i) => [t, { id: i, valores: v }]));
  const chamadas = [];
  const titulo = (range) => range.match(/^'(.+?)'/)?.[1] ?? range.split('!')[0];
  const linhaDe = (range) => Number(range.match(/![A-Z]+(\d+)/)?.[1] || 1);
  const porId = (id) => [...abas.values()].find((a) => a.id === id);
  return {
    chamadas, abas,
    spreadsheets: {
      async get() { return { data: { properties: { title: 'Teste' }, sheets: [...abas].map(([t, a]) => ({ properties: { title: t, sheetId: a.id } })) } }; },
      async batchUpdate({ requestBody }) {
        chamadas.push(['batchUpdate', requestBody.requests.map((r) => Object.keys(r)[0])]);
        for (const r of requestBody.requests) {
          if (r.addSheet) abas.set(r.addSheet.properties.title, { id: 100 + abas.size, valores: [] });
          if (r.deleteDimension) porId(r.deleteDimension.range.sheetId).valores.splice(r.deleteDimension.range.startIndex, 1);
          if (r.appendCells) porId(r.appendCells.sheetId).valores.push(...r.appendCells.rows.map((l) => l.values.map((c) => c.userEnteredValue.stringValue)));
        }
        return { data: {} };
      },
      values: {
        async batchGet({ ranges }) { return { data: { valueRanges: ranges.map((r) => ({ values: r.includes('!1:1') ? abas.get(titulo(r)).valores.slice(0, 1) : abas.get(titulo(r)).valores })) } }; },
        async get({ range }) { return { data: { values: abas.get(titulo(range)).valores } }; },
        async batchUpdate({ requestBody }) {
          chamadas.push(['values.batchUpdate', requestBody.valueInputOption]);
          for (const d of requestBody.data) abas.get(titulo(d.range)).valores[0] = d.values[0];
          return { data: {} };
        },
        async append({ range, valueInputOption, insertDataOption, requestBody }) {
          chamadas.push(['append', valueInputOption, insertDataOption]);
          abas.get(titulo(range)).valores.push(...requestBody.values);
          return { data: {} };
        },
        async update({ range, valueInputOption, requestBody }) {
          chamadas.push(['update', range, valueInputOption]);
          const a = abas.get(titulo(range)).valores; const n = linhaDe(range);
          requestBody.values.forEach((l, i) => { a[n - 1 + i] = l; });
          return { data: {} };
        },
        async clear({ range }) { chamadas.push(['clear', range]); const a = abas.get(titulo(range)).valores; a.splice(1); return { data: {} }; },
      },
    },
  };
}

test('prepara a planilha: cria as abas que faltam e completa os cabeçalhos', async () => {
  const cliente = clienteFalso({ Registros: [['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa']], 'como preencher': [['Aba']] });
  const backend = await criarBackendPlanilha({ planilhaId: 'x', cliente });
  const r = await backend.preparar();
  assert.deepEqual(r.criadas, ['usuarios', 'escalas', 'postos', 'pedidos', 'balneabilidade']);
  // A aba "Registros" (com maiúscula) foi reconhecida e ganhou as colunas que faltavam, no fim.
  assert.deepEqual(cliente.abas.get('Registros').valores[0], ['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa', 'id', 'corrige', 'autor']);
  assert.ok(cliente.chamadas.some(([nome, opcao]) => nome === 'values.batchUpdate' && opcao === 'RAW'));
});

test('lê valores formatados em português, grava RAW e troca linhas da escala numa operação só', async () => {
  const cliente = clienteFalso({
    registros: [['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa', 'id', 'corrige', 'autor']],
    usuarios: [['usuario', 'nome', 'perfil', 'posto_padrao', 'senha_hash', 'ativo', 'criado_em'], ['417', 'Rita', 'Guarda-vidas', 'L07', '$2b$04$x', 'Sim', '']],
    escalas: [['data', 'posto', 'usuario', 'previsto'], ['09/12/2026', 'L07', '0417', '2'], ['10/12/2026', 'L07', '0417', '2']],
    postos: [['codigo', 'praia', 'nome', 'latitude', 'longitude', 'conferido'], ['L07', 'joaquina', 'Posto Central', '-27,629100', '-48,449100', 'sim']],
    pedidos: [['id']], balneabilidade: [['codigo']],
  });
  const backend = await criarBackendPlanilha({ planilhaId: 'x', cliente });
  await backend.preparar();
  const repo = criarRepositorio(backend, { ttl: 0 });
  const s = await repo.obter();
  assert.equal(s.usuarios[0].usuario, '0417');
  assert.equal(s.postos.find((p) => p.codigo === 'L07').latitude, -27.6291);
  assert.equal(s.escalas[0].data, '2026-12-09');

  await repo.anexarRegistro({ data_hora: '2026-12-09 08:00:00', usuario: '0417', posto: 'L07', tipo: 'entrada', origem: 'terminal', id: 'T1' });
  assert.deepEqual(cliente.chamadas.find((c) => c[0] === 'append'), ['append', 'RAW', 'INSERT_ROWS']);

  await repo.atualizarUsuario('0417', { ativo: false });
  assert.deepEqual(cliente.chamadas.find((c) => c[0] === 'update').slice(1), ["'usuarios'!A2:G2", 'RAW']);
  assert.equal(cliente.abas.get('usuarios').valores[1][5], 'não');

  await repo.substituirEscala('2026-12-09', 'L07', [{ usuario: '0388', previsto: 3 }]);
  const ultimo = cliente.chamadas.filter((c) => c[0] === 'batchUpdate').at(-1);
  assert.deepEqual(ultimo[1], ['deleteDimension', 'appendCells']);
  assert.deepEqual(cliente.abas.get('escalas').valores.slice(1), [['10/12/2026', 'L07', '0417', '2'], ['2026-12-09', 'L07', '0388', '3']]);
});

test('credenciais: aceita o JSON da chave, em texto ou base64, e recusa o que não é chave', () => {
  const json = JSON.stringify({ type: 'service_account', client_email: 'robo@projeto.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n' });
  const c = lerCredenciais({ GOOGLE_CREDENCIAIS: json });
  assert.equal(c.client_email, 'robo@projeto.iam.gserviceaccount.com');
  assert.match(c.private_key, /KEY-----\nabc\n/);
  assert.equal(lerCredenciais({ GOOGLE_CREDENCIAIS: Buffer.from(json).toString('base64') }).client_email, 'robo@projeto.iam.gserviceaccount.com');
  assert.equal(lerCredenciais({}), null);
  assert.throws(() => lerCredenciais({ GOOGLE_CREDENCIAIS: '{"a":1}' }), /client_email/);
});
