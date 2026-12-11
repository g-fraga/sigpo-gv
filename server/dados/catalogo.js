// Catálogo fixo do site: regiões, as 42 praias + Lagoa da Conceição e os postos (server/catalogo/*.csv).
// A aba "postos" da planilha é uma cópia editável: o que estiver lá (nome, posição, conferido,
// horário) vale por cima do catálogo, e um código novo na aba vira um posto novo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normNumero, normSimNao, normHora, normPosto, simplificar } from './normalizar.js';

const pasta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../catalogo');

export const REGIOES = [
  { id: 'N', nome: 'Norte da Ilha', curto: 'Norte' },
  { id: 'L', nome: 'Leste da Ilha', curto: 'Leste' },
  { id: 'S', nome: 'Sul da Ilha', curto: 'Sul' },
  { id: 'C', nome: 'Centro e Continente', curto: 'Centro e Continente' },
];
const NOME_REGIAO = Object.fromEntries(REGIOES.map((r) => [r.id, r.nome]));
export const nomeRegiao = (id) => NOME_REGIAO[id] || '';

export const HORARIO_PADRAO = { inicio: '08:00', fim: '19:00' };

function lerCsv(arquivo) {
  const [cab, ...linhas] = fs.readFileSync(path.join(pasta, arquivo), 'utf8').trim().split(/\r?\n/);
  const colunas = cab.split(';');
  return linhas.filter(Boolean).map((l) => Object.fromEntries(l.split(';').map((v, i) => [colunas[i], v.trim()])));
}

export const PRAIAS = lerCsv('praias.csv').map((p, i) => ({
  slug: p.slug, nome: p.praia, regiao_id: p.regiao, regiao: nomeRegiao(p.regiao), observacao: p.observacao || null, ordem: i + 1,
}));
const PRAIA_POR_SLUG = new Map(PRAIAS.map((p) => [p.slug, p]));
export const praiaPorSlug = (slug) => PRAIA_POR_SLUG.get(slug) || null;

export const POSTOS_CATALOGO = lerCsv('postos.csv').map((p) => ({
  codigo: p.codigo, slug: p.praia, nome: p.posto, tipo: p.tipo, sazonal: p.sazonal === 'sim',
  latitude: Number(p.latitude), longitude: Number(p.longitude), conferido: p.precisao === 'conferida', observacao: p.observacao || null,
}));

// Junta o catálogo com a aba "postos". Devolve a lista na ordem do mapa (norte → sul).
export function mesclarPostos(abaPostos = []) {
  const porCodigo = new Map(POSTOS_CATALOGO.map((p) => [p.codigo, { ...p }]));
  for (const linha of abaPostos) {
    const codigo = normPosto(linha.codigo);
    if (!codigo) continue;
    const slug = simplificar(linha.praia).replace(/\s+/g, '-');
    const base = porCodigo.get(codigo) || (praiaPorSlug(slug) ? { codigo, slug, nome: '', tipo: 'guarita', sazonal: false, observacao: null, latitude: null, longitude: null, conferido: false } : null);
    if (!base) continue; // código novo com praia desconhecida: ignorado
    if (praiaPorSlug(slug)) base.slug = slug;
    if (String(linha.nome || '').trim()) base.nome = String(linha.nome).trim();
    const lat = normNumero(linha.latitude); const lon = normNumero(linha.longitude);
    if (lat != null && lon != null && lat > -28.2 && lat < -27.2 && lon > -48.8 && lon < -48.2) { base.latitude = lat; base.longitude = lon; }
    if (String(linha.conferido ?? '').trim()) base.conferido = normSimNao(linha.conferido, false);
    base.hora_inicio = normHora(linha.hora_inicio) || base.hora_inicio;
    base.hora_fim = normHora(linha.hora_fim) || base.hora_fim;
    base.na_planilha = true;
    porCodigo.set(codigo, base);
  }
  return [...porCodigo.values()]
    .filter((p) => p.nome && p.latitude != null && p.longitude != null)
    .map((p) => {
      const praia = praiaPorSlug(p.slug);
      return {
        ...p,
        praia: praia.nome, regiao_id: praia.regiao_id, regiao: praia.regiao, ordem: praia.ordem,
        hora_inicio: p.hora_inicio || HORARIO_PADRAO.inicio, hora_fim: p.hora_fim || HORARIO_PADRAO.fim,
        na_planilha: Boolean(p.na_planilha),
      };
    })
    .sort((a, b) => a.ordem - b.ordem || (a.tipo === b.tipo ? 0 : a.tipo === 'guarita' ? -1 : 1) || a.codigo.localeCompare(b.codigo))
    // Número simples para mostrar na tela (Posto 1, Posto 2...). O código (N01, L07) continua sendo a chave interna.
    .map((p, i) => ({ ...p, numero: i + 1 }));
}
