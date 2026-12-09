// Planilha do Google (Google Sheets API) acessada por uma conta de serviço.
// A planilha é privada: só a conta de serviço (e quem você compartilhar) consegue abrir.
// As credenciais ficam em variáveis de ambiente no Render, nunca no código.
//
//   PLANILHA_ID          o código da planilha (o trecho entre /d/ e /edit no link)
//   GOOGLE_CREDENCIAIS   o conteúdo do arquivo JSON da chave da conta de serviço (ou o JSON em base64)
//   ou GOOGLE_APPLICATION_CREDENTIALS = caminho do arquivo JSON (ex.: um "Secret File" do Render)
//
// Escritas usam valueInputOption RAW: o Google guarda o texto como veio (sem virar fórmula
// e sem tirar o zero de "0417").
import fs from 'node:fs';
import { ABAS, COLUNAS_TEXTO } from './abas.js';
import { chaveCabecalho } from './normalizar.js';

export function lerCredenciais(env = process.env) {
  let txt = env.GOOGLE_CREDENCIAIS?.trim();
  if (!txt && env.GOOGLE_APPLICATION_CREDENTIALS) txt = fs.readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8').trim();
  if (!txt) return null;
  if (!txt.startsWith('{')) txt = Buffer.from(txt, 'base64').toString('utf8');
  let c;
  try { c = JSON.parse(txt); } catch { throw new Error('GOOGLE_CREDENCIAIS não é um JSON válido. Cole o conteúdo inteiro do arquivo da chave.'); }
  if (!c.client_email || !c.private_key) throw new Error('As credenciais não têm client_email e private_key. Use o arquivo JSON da chave da conta de serviço.');
  return { client_email: c.client_email, private_key: String(c.private_key).replace(/\\n/g, '\n') };
}

// 1 → A, 27 → AA
export function letraColuna(n) {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

// Mensagem clara para os erros mais comuns da API do Google.
function traduzirErro(e, email) {
  const status = Number(e?.response?.status || e?.status || e?.code) || null;
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(e?.message || '')) return new Error('A Google Sheets API não está ativada no projeto da conta de serviço (Google Cloud > APIs e serviços > Biblioteca > Google Sheets API > Ativar).');
  if (status === 403) return new Error(`A conta de serviço não tem acesso à planilha. Compartilhe a planilha com ${email || 'o e-mail da conta de serviço'} como Editor.`);
  if (status === 404) return new Error('Planilha não encontrada. Confira o PLANILHA_ID.');
  if (status === 429) return new Error('Limite de uso da API do Google atingido. Tente de novo em 1 minuto.');
  const erro = new Error(`Falha ao falar com a planilha do Google: ${e?.message || e}`);
  erro.status = status;
  return erro;
}

export async function criarBackendPlanilha({ planilhaId, credenciais, cliente }) {
  if (!planilhaId) throw new Error('Falta a variável PLANILHA_ID.');
  if (!cliente) {
    const { sheets, auth } = await import('@googleapis/sheets');
    const jwt = new auth.JWT({ email: credenciais.client_email, key: credenciais.private_key, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
    cliente = sheets({ version: 'v4', auth: jwt });
  }
  const ss = cliente.spreadsheets;
  const email = credenciais?.client_email;
  const titulos = {}; // nome da aba no sistema → título real na planilha (aceita "Registros" ou "registros")
  const ids = {};     // título real → sheetId
  const rodar = async (fn) => { try { return await fn(); } catch (e) { throw traduzirErro(e, email); } };
  const faixa = (aba, resto = '') => `'${titulos[aba] || aba}'${resto}`;

  async function carregarAbas() {
    const r = await rodar(() => ss.get({ spreadsheetId: planilhaId, fields: 'properties.title,sheets.properties(sheetId,title)' }));
    for (const k of Object.keys(ids)) delete ids[k];
    for (const s of r.data.sheets || []) ids[s.properties.title] = s.properties.sheetId;
    for (const aba of Object.keys(ABAS)) {
      const real = Object.keys(ids).find((t) => chaveCabecalho(t) === aba);
      if (real) titulos[aba] = real; else delete titulos[aba];
    }
    return r.data;
  }

  const separar = (valores = []) => ({ cabecalho: (valores[0] || []).map(String), linhas: valores.slice(1).map((l) => l.map((v) => String(v ?? ''))) });

  const backend = {
    tipo: 'planilha',
    descricao: 'planilha do Google',
    email,
    titulo: null,

    // Cria as abas e colunas que faltam. Não mexe no que já existe.
    async preparar() {
      const info = await carregarAbas();
      backend.titulo = info.properties?.title || null;
      if (backend.titulo) backend.descricao = `planilha do Google "${backend.titulo}"`;
      const novas = Object.keys(ABAS).filter((a) => !titulos[a]);
      if (novas.length) {
        await rodar(() => ss.batchUpdate({
          spreadsheetId: planilhaId,
          requestBody: { requests: novas.map((a) => ({ addSheet: { properties: { title: a, gridProperties: { frozenRowCount: 1 } } } })) },
        }));
        await carregarAbas();
        // Colunas de texto (usuário, posto, código) e cabeçalho em negrito, só nas abas criadas agora.
        const requests = [];
        for (const a of novas) {
          const sheetId = ids[titulos[a]];
          requests.push({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
          for (const c of COLUNAS_TEXTO[a] || []) {
            const i = ABAS[a].indexOf(c);
            requests.push({ repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: i, endColumnIndex: i + 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } });
          }
        }
        await rodar(() => ss.batchUpdate({ spreadsheetId: planilhaId, requestBody: { requests } }));
      }
      // Cabeçalhos: acrescenta no fim da linha 1 as colunas que faltam.
      const abas = Object.keys(ABAS);
      const r = await rodar(() => ss.values.batchGet({ spreadsheetId: planilhaId, ranges: abas.map((a) => faixa(a, '!1:1')) }));
      const dados = [];
      abas.forEach((a, i) => {
        const atual = (r.data.valueRanges?.[i]?.values?.[0] || []).map(String);
        const tem = new Set(atual.map(chaveCabecalho));
        const faltam = ABAS[a].filter((c) => !tem.has(c));
        if (faltam.length) dados.push({ range: faixa(a, '!A1'), values: [[...atual, ...faltam]] });
      });
      if (dados.length) await rodar(() => ss.values.batchUpdate({ spreadsheetId: planilhaId, requestBody: { valueInputOption: 'RAW', data: dados } }));
      return { criadas: novas, colunas: dados.length };
    },

    // Todas as abas numa chamada só (conta como 1 leitura na cota da API).
    async lerTudo() {
      const abas = Object.keys(ABAS);
      const r = await rodar(() => ss.values.batchGet({ spreadsheetId: planilhaId, ranges: abas.map((a) => faixa(a)), valueRenderOption: 'FORMATTED_VALUE' }));
      return Object.fromEntries(abas.map((a, i) => [a, separar(r.data.valueRanges?.[i]?.values)]));
    },

    async lerAba(aba) {
      const r = await rodar(() => ss.values.get({ spreadsheetId: planilhaId, range: faixa(aba), valueRenderOption: 'FORMATTED_VALUE' }));
      return separar(r.data.values);
    },

    async anexar(aba, linhas) {
      if (!linhas.length) return;
      await rodar(() => ss.values.append({
        spreadsheetId: planilhaId, range: faixa(aba, '!A1'), valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS',
        requestBody: { values: linhas },
      }));
    },

    // indice = posição entre as linhas de dados (0 = linha 2 da planilha).
    async atualizarLinha(aba, indice, valores) {
      const n = indice + 2;
      await rodar(() => ss.values.update({
        spreadsheetId: planilhaId, range: faixa(aba, `!A${n}:${letraColuna(valores.length)}${n}`), valueInputOption: 'RAW',
        requestBody: { values: [valores] },
      }));
    },

    // Apaga algumas linhas e acrescenta outras numa operação só (ou tudo dá certo, ou nada muda).
    async substituirLinhas(aba, indices, novas) {
      const sheetId = ids[titulos[aba]];
      const requests = [...new Set(indices)].sort((a, b) => b - a).map((i) => ({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: i + 1, endIndex: i + 2 } } }));
      if (novas.length) {
        requests.push({ appendCells: { sheetId, fields: 'userEnteredValue', rows: novas.map((l) => ({ values: l.map((v) => ({ userEnteredValue: { stringValue: String(v ?? '') } })) })) } });
      }
      if (requests.length) await rodar(() => ss.batchUpdate({ spreadsheetId: planilhaId, requestBody: { requests } }));
    },

    // Troca todas as linhas de dados de uma aba (usado só na cópia do boletim do IMA).
    async substituirTudo(aba, linhas) {
      await rodar(() => ss.values.clear({ spreadsheetId: planilhaId, range: faixa(aba, '!A2:ZZ') }));
      if (linhas.length) {
        await rodar(() => ss.values.update({ spreadsheetId: planilhaId, range: faixa(aba, '!A2'), valueInputOption: 'RAW', requestBody: { values: linhas } }));
      }
    },
  };
  return backend;
}
