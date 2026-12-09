// Liga cada ponto de coleta do IMA a uma praia do catálogo do SIGPO-GV (pelo slug) e a uma região.
// O IMA escreve "Praia dos Ingleses", "Praia do Cachoeira do Bom Jesus" (com "do") e às vezes espaços
// duplos; o nome é simplificado antes de comparar. Pontos de lugares fora do catálogo (Beira-Mar Norte,
// Lagoa do Peri...) continuam na lista, só sem link para a página da praia.
import { simplificar } from '../dados/normalizar.js';
import { PRAIAS, praiaPorSlug, nomeRegiao } from '../dados/catalogo.js';

// "Praia da Armação do Pântano do Sul" → "armacao do pantano do sul"
export function chaveBalneario(nome) {
  return simplificar(nome).replace(/^praia\s+(d[aeo]s?\s+)?/, '').replace(/\s*-\s*/g, '-').trim();
}

// Nomes do IMA que não batem direto com o catálogo. Valor = slug da praia, ou { regiao } para
// lugares monitorados que não estão no catálogo do site.
// Atenção: "Matadouro" (continente) não é "Matadeiro" (sul da Ilha).
export const ASSOCIACOES = {
  'armacao do pantano do sul': 'armacao',
  'lagoinha': 'lagoinha-do-norte',
  'jurere': 'jurere-tradicional',
  'saudade': 'praia-da-saudade',
  'meio': 'praia-do-meio',
  'palmeiras': 'praia-das-palmeiras',
  'balneario': 'balneario-do-estreito',
  'forte': 'praia-do-forte',
  'beira-mar norte': { regiao: 'C' },
  'beira mar norte': { regiao: 'C' },
  'jardim atlantico': { regiao: 'C' },
  'jose mendes': { regiao: 'C' },
  'matadouro': { regiao: 'C' },
  'saco dos limoes': { regiao: 'C' },
  'coqueiros': { regiao: 'C' },
  'base aerea': { regiao: 'S' },
  'lagoa do peri': { regiao: 'S' },
};

// Chaves automáticas a partir do catálogo: "ingleses", "barra da lagoa", "brava"...
const AUTOMATICAS = new Map();
for (const p of PRAIAS) {
  AUTOMATICAS.set(p.slug.replace(/-/g, ' '), p.slug);
  AUTOMATICAS.set(chaveBalneario(p.nome).replace(/\s*\(.*\)$/, ''), p.slug);
}

export function associarBalneario(nome) {
  const chave = chaveBalneario(nome);
  const manual = ASSOCIACOES[chave];
  if (typeof manual === 'string') return { praia: manual, regiao_id: praiaPorSlug(manual)?.regiao_id || null };
  if (manual) return { praia: null, regiao_id: manual.regiao };
  const slug = AUTOMATICAS.get(chave);
  if (slug) return { praia: slug, regiao_id: praiaPorSlug(slug).regiao_id };
  return { praia: null, regiao_id: null };
}

const distancia2 = (a, b) => ((a.latitude - b.latitude) ** 2) + (((a.longitude - b.longitude) * 0.89) ** 2);

// Associa todos os pontos. Um balneário novo, que ninguém conhece ainda, fica na região do ponto
// conhecido mais próximo (ou em "Centro e Continente", se não tiver coordenadas).
export function associarPontos(pontos) {
  const saida = pontos.map((p) => ({ ...p, ...associarBalneario(p.balneario) }));
  const conhecidos = saida.filter((p) => p.regiao_id && p.latitude != null);
  for (const p of saida) {
    if (p.regiao_id) continue;
    let melhor = null;
    if (p.latitude != null) for (const c of conhecidos) if (!melhor || distancia2(p, c) < distancia2(p, melhor)) melhor = c;
    p.regiao_id = melhor?.regiao_id || 'C';
  }
  return saida.map((p) => ({ ...p, praia_nome: p.praia ? praiaPorSlug(p.praia).nome : null, regiao: nomeRegiao(p.regiao_id) }));
}
