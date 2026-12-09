// API pública: o que qualquer visitante pode ver. Só números agregados, sem dados pessoais.
import { Router } from 'express';
import crypto from 'node:crypto';
import { dados } from '../dados/index.js';
import { PRAIAS, REGIOES, praiaPorSlug } from '../dados/catalogo.js';
import { situacaoDosPostos, paraPublico } from '../regras/presenca.js';
import { boletimPublico, pontosDaPraia, sincronizarBalneabilidade } from '../balneabilidade/servico.js';
import { usuarioDaSessao } from './auth.js';

const rotas = Router();

export function resumir(postos) {
  const emHorario = postos.filter((p) => p.em_horario);
  const comInfo = emHorario.filter((p) => !p.sem_sinal && !p.sem_informacao);
  return {
    postos: postos.length,
    em_operacao: comInfo.filter((p) => p.presentes > 0).length,
    no_posto: comInfo.reduce((s, p) => s + p.presentes, 0),
    previstos: postos.reduce((s, p) => s + (p.previsto || 0), 0),
    sem_atualizacao: emHorario.filter((p) => p.sem_sinal || p.sem_informacao).length,
  };
}

// Situação geral da praia, a partir dos postos dela.
function statusDaPraia(postos) {
  if (!postos.length) return 'sem_posto';
  if (postos.every((p) => !p.em_horario)) return 'fechado';
  const ordem = ['sem_efetivo', 'reduzido', 'completo'];
  const comInfo = postos.filter((p) => p.em_horario && !['sem_atualizacao', 'fechado'].includes(p.status));
  if (!comInfo.length) return 'sem_atualizacao';
  return ordem.find((s) => comInfo.some((p) => p.status === s)) || 'sem_atualizacao';
}

const media = (lista, campo) => (lista.length ? lista.reduce((s, p) => s + p[campo], 0) / lista.length : null);

// Resumo da balneabilidade de uma praia: quantos pontos próprios e impróprios.
function aguaDaPraia(pontos) {
  if (!pontos.length) return null;
  return { pontos: pontos.length, proprias: pontos.filter((p) => p.condicao === 'propria').length, improprias: pontos.filter((p) => p.condicao === 'impropria').length };
}

function montarPraias(catalogo, postos, balneabilidade) {
  return catalogo.map((pr) => {
    const lista = postos.filter((p) => p.slug === pr.slug);
    return {
      slug: pr.slug, nome: pr.nome, regiao_id: pr.regiao_id, regiao: pr.regiao, observacao: pr.observacao,
      ...resumir(lista), status: statusDaPraia(lista), ids: lista.map((p) => p.id),
      latitude: media(lista, 'latitude'), longitude: media(lista, 'longitude'), // centro da praia = média dos postos
      agua: aguaDaPraia(pontosDaPraia(pr.slug, balneabilidade)),
    };
  });
}

// GET /api/publico/situacao → relógio, totais da cidade, praias, postos e resumo da balneabilidade.
rotas.get('/situacao', async (req, res) => {
  const s = await dados().obter();
  const { relogio, postos } = situacaoDosPostos(s);
  const publicos = postos.map(paraPublico);
  const agua = boletimPublico();
  res.json({
    relogio, totais: resumir(publicos), regioes: REGIOES, praias: montarPraias(PRAIAS, publicos, agua), postos: publicos,
    balneabilidade: { fonte: agua.fonte, boletim: agua.boletim, resumo: agua.resumo, avisos: agua.avisos },
  });
});

// GET /api/publico/praias/:slug → uma praia, seus postos e os pontos de coleta do IMA.
rotas.get('/praias/:slug', async (req, res) => {
  const pr = praiaPorSlug(req.params.slug);
  if (!pr) return res.status(404).json({ erro: 'Praia não encontrada.' });
  const s = await dados().obter();
  const { relogio, postos } = situacaoDosPostos(s, { praia: pr.slug });
  const daPraia = postos.map(paraPublico);
  const agua = boletimPublico();
  const [praia] = montarPraias([pr], daPraia, agua);
  res.json({ relogio, praia, postos: daPraia, balneabilidade: { fonte: agua.fonte, boletim: agua.boletim, avisos: agua.avisos, pontos: pontosDaPraia(pr.slug, agua) } });
});

// GET /api/publico/balneabilidade → todos os pontos de Florianópolis do último boletim do IMA.
rotas.get('/balneabilidade', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json(boletimPublico());
});

export default rotas;

// POST /api/balneabilidade/sincronizar → busca o boletim agora.
// Para um agendador externo (Cron Job do Render, GitHub Actions): cabeçalho "Authorization: Bearer <IMA_SINC_CHAVE>".
// Também funciona com o login de administração.
export const rotaSincronizarBalneabilidade = Router().post('/sincronizar', async (req, res) => {
  const esperada = process.env.IMA_SINC_CHAVE;
  const recebida = String(req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const chaveOk = Boolean(esperada) && crypto.timingSafeEqual(crypto.createHash('sha256').update(recebida).digest(), crypto.createHash('sha256').update(esperada).digest());
  const admin = !chaveOk && (await usuarioDaSessao(req))?.perfil === 'admin';
  if (!chaveOk && !admin) return res.status(401).json({ erro: 'Não autorizado.' });
  const r = await sincronizarBalneabilidade();
  res.status(r.ok ? 200 : 502).json(r);
});
