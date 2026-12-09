// Sincronização do boletim de balneabilidade do IMA.
// - Busca os pontos no site do IMA, associa às praias e guarda o último boletim válido em
//   dados/balneabilidade.json (e uma cópia na aba "balneabilidade" da planilha, que sobrevive
//   quando o servidor do Render reinicia e perde os arquivos).
// - Se a busca falhar, o site continua mostrando o último boletim válido, com a data dele.
// - Roda ao ligar (se o boletim guardado estiver velho) e depois a cada IMA_INTERVALO_HORAS (padrão 6).
//   Também pode ser chamada por um agendador externo: POST /api/balneabilidade/sincronizar.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buscarPontosIma, IMA_SITE } from './ima.js';
import { associarPontos } from './associacao.js';
import { REGIOES } from '../dados/catalogo.js';
import { normData, normNumero } from '../dados/normalizar.js';
import { agora, horaReal, paraMs, somaDias } from '../dados/tempo.js';

export const FONTE = { nome: 'Instituto do Meio Ambiente de Santa Catarina (IMA)', sigla: 'IMA', url: IMA_SITE };
const DIAS_COLETA_ANTIGA = 30;

const estado = { boletim: null, ultima_tentativa: null, erro: null, sincronizando: null };
let opcoes = { arquivo: null, repo: null, buscar: fetch };

export function configurarBalneabilidade({ arquivo, repo, buscar } = {}) {
  opcoes = { arquivo: arquivo ?? opcoes.arquivo, repo: repo ?? opcoes.repo, buscar: buscar ?? opcoes.buscar };
}
export function zerarBalneabilidade() {
  Object.assign(estado, { boletim: null, ultima_tentativa: null, erro: null, sincronizando: null });
}

const hashDe = (pontos) => crypto.createHash('sha1').update(JSON.stringify(pontos.map((p) => [p.codigo, p.condicao, p.ultima_coleta, p.localizacao]))).digest('hex');

function montarBoletim(pontos, buscadoEm) {
  const associados = associarPontos(pontos);
  const datas = associados.map((p) => p.ultima_coleta).filter(Boolean).sort();
  return { fonte: FONTE, buscado_em: buscadoEm, coleta_mais_recente: datas.at(-1) || null, hash: hashDe(associados), pontos: associados };
}

// Lê o último boletim guardado: primeiro o arquivo; se não houver (servidor reiniciado), a aba da planilha.
export async function carregarBoletimGuardado() {
  if (opcoes.arquivo && fs.existsSync(opcoes.arquivo)) {
    try {
      const b = JSON.parse(fs.readFileSync(opcoes.arquivo, 'utf8'));
      if (Array.isArray(b.pontos) && b.pontos.length) { estado.boletim = montarBoletim(b.pontos, b.buscado_em); return 'arquivo'; }
    } catch (e) { console.warn('Balneabilidade: arquivo guardado ilegível:', e.message); }
  }
  if (opcoes.repo) {
    try {
      const linhas = await opcoes.repo.lerBalneabilidade();
      const pontos = linhas.filter((l) => l.codigo && l.condicao).map((l) => ({
        codigo: l.codigo, ponto: l.ponto, numero: Number(String(l.ponto).match(/\d+/)?.[0]) || null, balneario: l.balneario, localizacao: l.localizacao,
        latitude: normNumero(l.latitude), longitude: normNumero(l.longitude), condicao: l.condicao, ultima_coleta: normData(l.ultima_coleta), chuva: null,
      }));
      if (pontos.length) { estado.boletim = montarBoletim(pontos, linhas.find((l) => l.buscado_em)?.buscado_em || null); return 'planilha'; }
    } catch (e) { console.warn('Balneabilidade: não deu para ler a cópia na planilha:', e.message); }
  }
  return null;
}

function guardar(boletim) {
  if (opcoes.arquivo) {
    fs.mkdirSync(path.dirname(opcoes.arquivo), { recursive: true });
    const temporario = opcoes.arquivo + '.tmp';
    fs.writeFileSync(temporario, JSON.stringify({ fonte: boletim.fonte, buscado_em: boletim.buscado_em, pontos: boletim.pontos.map(({ praia_nome, regiao, ...p }) => p) }, null, 1));
    fs.renameSync(temporario, opcoes.arquivo); // troca de uma vez: nunca fica um arquivo pela metade
  }
}

async function copiarParaPlanilha(boletim) {
  if (!opcoes.repo) return;
  try {
    await opcoes.repo.salvarBalneabilidade(boletim.pontos.map((p) => ({
      codigo: p.codigo, balneario: p.balneario, ponto: p.ponto, localizacao: p.localizacao, condicao: p.condicao, ultima_coleta: p.ultima_coleta || '',
      latitude: p.latitude ?? '', longitude: p.longitude ?? '', praia: p.praia || '', regiao: p.regiao_id, buscado_em: boletim.buscado_em,
    })));
  } catch (e) { console.warn('Balneabilidade: não deu para copiar o boletim para a planilha:', e.message); }
}

// Busca o boletim agora. Uma busca de cada vez.
export function sincronizarBalneabilidade() {
  if (!estado.sincronizando) {
    estado.sincronizando = (async () => {
      estado.ultima_tentativa = horaReal();
      try {
        const pontos = await buscarPontosIma({ buscar: opcoes.buscar });
        const novo = montarBoletim(pontos, horaReal());
        const mudou = novo.hash !== estado.boletim?.hash;
        estado.boletim = novo; estado.erro = null;
        guardar(novo);
        if (mudou) await copiarParaPlanilha(novo);
        return { ok: true, mudou, pontos: novo.pontos.length, coleta_mais_recente: novo.coleta_mais_recente };
      } catch (e) {
        estado.erro = e.message;
        return { ok: false, erro: e.message, mantido: Boolean(estado.boletim) };
      }
    })().finally(() => { estado.sincronizando = null; });
  }
  return estado.sincronizando;
}

export async function iniciarSincronizacaoBalneabilidade({ intervaloHoras = Number(process.env.IMA_INTERVALO_HORAS) || 6, buscarAoIniciar = true } = {}) {
  const origem = await carregarBoletimGuardado();
  if (origem) console.log(`Balneabilidade: boletim guardado carregado (${origem}, buscado em ${estado.boletim.buscado_em || 'data desconhecida'}).`);
  const idadeMs = estado.boletim?.buscado_em ? Date.now() - paraMs(estado.boletim.buscado_em) : Infinity;
  if (buscarAoIniciar && !(idadeMs < intervaloHoras * 3600_000)) {
    sincronizarBalneabilidade().then((r) => console.log(r.ok ? `Balneabilidade: ${r.pontos} pontos do IMA (coletas até ${r.coleta_mais_recente}).` : `Balneabilidade: ${r.erro}`));
  }
  if (process.env.IMA_DESLIGADO === 'sim') return null;
  const relogio = setInterval(() => {
    sincronizarBalneabilidade().then((r) => { if (!r.ok) console.warn('Balneabilidade:', r.erro); });
  }, intervaloHoras * 3600_000);
  relogio.unref();
  return relogio;
}

// Resumo para o site: contagens, data e avisos. Os pontos vêm completos.
export function boletimPublico({ hoje = agora().data } = {}) {
  const b = estado.boletim;
  const pontos = (b?.pontos || []).map((p) => ({
    ...p, coleta_antiga: Boolean(p.ultima_coleta && p.ultima_coleta < somaDias(hoje, -DIAS_COLETA_ANTIGA)),
  }));
  const conta = (c) => pontos.filter((p) => p.condicao === c).length;
  const avisos = [];
  if (!b) avisos.push('O boletim do IMA ainda não foi carregado. Consulte o site oficial do IMA.');
  if (b?.coleta_mais_recente && b.coleta_mais_recente < somaDias(hoje, -14)) avisos.push(`A coleta mais recente é de ${b.coleta_mais_recente.split('-').reverse().join('/')}. Confira o site do IMA antes de ir à praia.`);
  if (b && estado.erro) avisos.push(`Não conseguimos atualizar com o IMA na última tentativa. Mostrando o boletim buscado em ${b.buscado_em ? b.buscado_em.slice(8, 10) + '/' + b.buscado_em.slice(5, 7) + ' às ' + b.buscado_em.slice(11, 16) : 'data desconhecida'}.`);
  return {
    fonte: FONTE,
    boletim: b ? { buscado_em: b.buscado_em, coleta_mais_recente: b.coleta_mais_recente } : null,
    resumo: { total: pontos.length, proprias: conta('propria'), improprias: conta('impropria'), suspensas: conta('suspensa') + conta('indefinida') },
    avisos,
    regioes: REGIOES,
    pontos,
  };
}

export const pontosDaPraia = (slug, publico = boletimPublico()) => publico.pontos.filter((p) => p.praia === slug);

export function estadoBalneabilidade() {
  return {
    pontos: estado.boletim?.pontos.length || 0,
    buscado_em: estado.boletim?.buscado_em || null,
    coleta_mais_recente: estado.boletim?.coleta_mais_recente || null,
    ultima_tentativa: estado.ultima_tentativa,
    erro: estado.erro,
    sincronizando: Boolean(estado.sincronizando),
  };
}
