// Terminal com teclado (ESP32).
// O aparelho grava cada entrada e saída numa planilha do Google, por meio do Apps Script.
// Este módulo busca os registros novos nessa planilha e grava no banco do site, como as leituras
// do terminal de pulseira: a presença no painel e a contagem pública passam a incluir o teclado.
//
// Configuração (variáveis de ambiente; no Render, em Environment):
//   PLANILHA_URL    link do Apps Script, o que termina em /exec
//   PLANILHA_CHAVE  a mesma chave secreta do config.h do ESP32 e do Codigo.gs
// Sem as duas, a busca fica desligada e o resto do site funciona normalmente.
import crypto from 'node:crypto';
import { query } from './db.js';
import { horaDaDemonstracao } from './relogio.js';

const INTERVALO = (Number(process.env.PLANILHA_INTERVALO_SEG) || 60) * 1000;   // busca a cada 1 minuto enquanto o servidor está no ar
const MARGEM = 10 * 60_000;        // relê os últimos 10 minutos para não perder nada (o que já entrou é ignorado)
const USUARIO_DE_TESTE = '0000';   // linha de teste do Apps Script: nunca entra no site
const TIPOS = { ENTRADA: 'apresentacao', SAIDA: 'saida', 'SAÍDA': 'saida' };

export function tecladoConfigurado() {
  return Boolean(process.env.PLANILHA_URL && process.env.PLANILHA_CHAVE);
}

async function lerConfig() {
  const linhas = await query("SELECT chave, valor FROM config WHERE chave LIKE 'teclado_%'");
  return Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
}

async function gravarConfig(valores) {
  for (const [chave, valor] of Object.entries(valores)) {
    await query('INSERT INTO config (chave, valor) VALUES ($1,$2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor', [chave, String(valor)]);
  }
}

// Uma busca de cada vez: se o painel pedir enquanto a rotina automática roda, os dois esperam a mesma.
let emAndamento = null;
export function sincronizarTeclado(opcoes) {
  if (!emAndamento) emAndamento = sincronizar(opcoes).finally(() => { emAndamento = null; });
  return emAndamento;
}

async function sincronizar({ buscar = fetch } = {}) {
  if (!tecladoConfigurado()) return { configurado: false, importados: 0 };
  const cfg = await lerConfig();
  const url = new URL(process.env.PLANILHA_URL);
  url.searchParams.set('acao', 'registros');
  url.searchParams.set('chave', process.env.PLANILHA_CHAVE);
  if (cfg.teclado_desde) url.searchParams.set('desde', new Date(Number(cfg.teclado_desde) - MARGEM).toISOString());

  let registros;
  try {
    registros = await buscarRegistros(url, buscar);
  } catch (e) {
    await gravarConfig({ teclado_ultima_busca: Date.now(), teclado_erro: e.message });
    return { configurado: true, importados: 0, erro: e.message };
  }

  const r = await importar(registros);
  const novos = {
    teclado_ultima_busca: Date.now(),
    teclado_erro: '',
    teclado_avisos: JSON.stringify(r.avisos),
    teclado_importados: Number(cfg.teclado_importados || 0) + r.importados,
  };
  if (r.maiorRecebido > Number(cfg.teclado_desde || 0)) novos.teclado_desde = r.maiorRecebido;
  await gravarConfig(novos);
  return { configurado: true, importados: r.importados, avisos: r.avisos };
}

// Pede os registros ao Apps Script. O link leva a chave, então ele nunca aparece em mensagens nem no log.
async function buscarRegistros(url, buscar) {
  let resposta;
  try {
    resposta = await buscar(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'A planilha demorou demais para responder.' : 'Não foi possível falar com a planilha. Confira a PLANILHA_URL.');
  }
  const texto = await resposta.text();
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    if (texto.trimStart().startsWith('<')) throw new Error('O Google pediu login. Implante o Apps Script com acesso para "Qualquer pessoa" e use o link que termina em /exec.');
    throw new Error(`A planilha respondeu algo inesperado (HTTP ${resposta.status}).`);
  }
  if (dados.erro === 'chave') throw new Error('A PLANILHA_CHAVE do site é diferente da chave do Apps Script.');
  if (dados.erro) throw new Error('O Apps Script respondeu: ' + dados.erro);
  if (!Array.isArray(dados.registros)) throw new Error('A planilha respondeu algo inesperado.');
  return dados.registros;
}

// Grava os registros que ainda não estão no banco. Devolve quantos entraram e os avisos para o painel.
async function importar(registros) {
  const gvs = new Map((await query('SELECT id, codigo, situacao, posto_id FROM guarda_vidas')).map((g) => [g.codigo, g]));
  const terminais = new Map((await query('SELECT id, codigo, posto_id FROM terminais')).map((t) => [t.codigo.toUpperCase(), t]));
  const avisos = new Set();
  let importados = 0;
  let maiorRecebido = 0;

  for (const r of registros) {
    const quandoMs = Date.parse(r.quando);
    const recebidoMs = Date.parse(r.recebido) || quandoMs;
    if (Number.isFinite(recebidoMs)) maiorRecebido = Math.max(maiorRecebido, recebidoMs);

    const usuario = String(r.usuario || '').trim();
    const tipo = TIPOS[String(r.tipo || '').trim().toUpperCase()];
    const aceito = r.resultado === 'OK';
    if (!/^\d{4}$/.test(usuario) || usuario === USUARIO_DE_TESTE || !tipo || !['OK', 'NEGADO'].includes(r.resultado) || !Number.isFinite(quandoMs)) continue;

    // O número digitado no teclado é o código do guarda-vidas: 0417 = GV 0417.
    const gv = gvs.get('GV ' + usuario);
    const nomeTerminal = String(r.terminal || '').trim();
    const terminal = terminais.get(nomeTerminal.toUpperCase());
    const postoId = terminal?.posto_id ?? gv?.posto_id;   // terminal desconhecido: vale o posto de lotação
    if (aceito && !gv) {
      avisos.add(`O número ${usuario} do teclado não é de um guarda-vidas do site. Cadastre o GV ${usuario} ou use no config.h o número de alguém cadastrado.`);
      continue;
    }
    if (!postoId) continue;   // tentativa negada de um número desconhecido, num terminal desconhecido: não há posto para mostrar

    // O código criado no ESP32 impede que o mesmo registro entre duas vezes.
    const codigoUnico = 'teclado:' + (/^[0-9A-Fa-f]{8}$/.test(r.codigo || '') ? String(r.codigo).toUpperCase()
      : crypto.createHash('sha1').update([nomeTerminal, r.quando, usuario, r.tipo, r.resultado].join('|')).digest('hex').slice(0, 16));
    const horaLeitura = await horaDaDemonstracao(quandoMs);
    const horaRecebida = await horaDaDemonstracao(recebidoMs);

    let situacao = 'valido';
    let obs = terminal ? null : `Terminal "${nomeTerminal}" não cadastrado: registrado no posto de lotação`;
    if (!aceito) {
      situacao = 'negado';
      obs = gv ? 'Senha incorreta no teclado' : `Número ${usuario} não cadastrado`;
    } else if (gv.situacao !== 'ativo') {
      situacao = 'negado';
      obs = `Guarda-vidas ${gv.situacao}`;
    } else {
      const [rep] = await query(`SELECT id FROM registros WHERE guarda_vidas_id = $1 AND posto_id = $2 AND tipo = $3 AND situacao = 'valido'
        AND hora_leitura BETWEEN $4::timestamp - interval '1 minute' AND $4::timestamp`, [gv.id, postoId, tipo, horaLeitura]);
      if (rep) { situacao = 'repique'; obs = 'Registro repetido em menos de 1 minuto'; }
    }

    const novos = await query(`INSERT INTO registros (codigo_unico, tipo, guarda_vidas_id, terminal_id, posto_id, hora_leitura, hora_recebida, sincronizado, origem, situacao, observacoes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,'teclado',$8,$9) ON CONFLICT (codigo_unico) DO NOTHING RETURNING id`,
    [codigoUnico, situacao === 'negado' ? 'negada' : tipo, gv?.id ?? null, terminal?.id ?? null, postoId, horaLeitura, horaRecebida, situacao, obs]);
    if (!novos.length) continue;   // já tinha entrado numa busca anterior
    importados++;

    if (terminal) {
      await query('UPDATE terminais SET ultima_comunicacao = GREATEST(COALESCE(ultima_comunicacao, $1::timestamp), $1::timestamp) WHERE id = $2', [horaRecebida, terminal.id]);
    }
    if (situacao === 'negado' && gv) {
      await query(`INSERT INTO alertas (chave, tipo, posto_id, guarda_vidas_id, titulo, detalhe, criado_em) VALUES ($1,'teclado',$2,$3,'Tentativa negada no teclado',$4,$5)
        ON CONFLICT (chave) DO NOTHING`, [codigoUnico, postoId, gv.id, `${obs} às ${horaLeitura.slice(11, 16)}.`, horaLeitura]);
    }
  }
  return { importados, avisos: [...avisos].slice(0, 5), maiorRecebido };
}

// Situação da ligação com a planilha, para o painel.
export async function statusTeclado() {
  const c = await lerConfig();
  const ultima = Number(c.teclado_ultima_busca || 0);
  let avisos = [];
  try { avisos = JSON.parse(c.teclado_avisos || '[]'); } catch { avisos = []; }
  return {
    configurado: tecladoConfigurado(),
    ultima_busca_seg: ultima ? Math.max(0, Math.round((Date.now() - ultima) / 1000)) : null,
    erro: c.teclado_erro || null,
    avisos,
    importados: Number(c.teclado_importados || 0),
  };
}

// Busca agora e depois a cada minuto. "antes" garante que o banco está pronto (virada do dia, nova versão).
export function iniciarSincronizacaoTeclado({ antes } = {}) {
  if (!tecladoConfigurado()) {
    console.log('Terminal com teclado: sem PLANILHA_URL e PLANILHA_CHAVE, a busca na planilha está desligada.');
    return null;
  }
  const rodar = async () => {
    try {
      if (antes) await antes();
      const r = await sincronizarTeclado();
      if (r.erro) console.warn('Terminal com teclado:', r.erro);
      else if (r.importados) console.log(`Terminal com teclado: ${r.importados} registro(s) novo(s) da planilha.`);
    } catch (e) {
      console.error('Terminal com teclado: falha na busca:', e.message);
    }
  };
  rodar();
  const relogio = setInterval(rodar, INTERVALO);
  relogio.unref();
  return relogio;
}
