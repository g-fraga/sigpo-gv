// Leitura dos dados públicos de balneabilidade do IMA (Instituto do Meio Ambiente de Santa Catarina).
// O mapa do site do IMA (balneabilidade.ima.sc.gov.br) carrega um JSON com todos os pontos de coleta do
// estado: município, balneário, ponto, localização, coordenadas, data da última coleta e condição.
// O site do SIGPO-GV só copia a conclusão do IMA (PRÓPRIO/IMPRÓPRIO); não recalcula nada.
import { simplificar, normData, normNumero } from '../dados/normalizar.js';

export const IMA_SITE = 'https://balneabilidade.ima.sc.gov.br/';
export const IMA_URL = 'https://balneabilidade.ima.sc.gov.br/relatorio/mapa';
export const FLORIANOPOLIS_IBGE = '4205407';
export const MINIMO_DE_PONTOS = 20; // menos que isso em Florianópolis = resposta estranha; mantém o boletim anterior

// O IMA já devolveu o JSON sozinho e também com outro conteúdo depois da primeira linha.
export function extrairJson(corpo) {
  const txt = String(corpo ?? '').trim();
  try { return JSON.parse(txt); } catch { /* tenta a primeira linha */ }
  const linha = txt.split('\n', 1)[0];
  const ini = linha.indexOf('['); const fim = linha.lastIndexOf(']');
  if (ini < 0 || fim < ini) throw new Error('A resposta do IMA não trouxe a lista de pontos.');
  return JSON.parse(linha.slice(ini, fim + 1));
}

export function normCondicao(txt) {
  const s = simplificar(txt);
  if (s.startsWith('impropri')) return 'impropria';
  if (s.startsWith('propri')) return 'propria';
  if (s.startsWith('suspens') || s.startsWith('interditad') || s.startsWith('sem ')) return 'suspensa';
  return 'indefinida';
}

const limpar = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Converte a lista do IMA nos pontos de Florianópolis, no formato do site.
// Aceita o formato atual (ULTIMA_COLETA e CONDICAO no ponto) e o antigo (lista ANALISES com DATA e CONDICAO).
export function lerPontosIma(lista, { ibge = FLORIANOPOLIS_IBGE, municipio = 'florianopolis' } = {}) {
  if (!Array.isArray(lista)) throw new Error('A resposta do IMA não é uma lista de pontos.');
  const pontos = [];
  for (const r of lista) {
    if (!r || typeof r !== 'object') continue;
    const doMunicipio = String(r.MUNICIPIO_COD_IBGE ?? '') === ibge || simplificar(r.MUNICIPIO) === municipio;
    if (!doMunicipio) continue;
    let condicao = r.CONDICAO; let coleta = r.ULTIMA_COLETA; let chuva = null;
    if (Array.isArray(r.ANALISES) && r.ANALISES.length) {
      const analises = r.ANALISES.map((a) => ({ ...a, iso: normData(a.DATA) })).filter((a) => a.iso).sort((a, b) => b.iso.localeCompare(a.iso));
      if (analises[0]) { coleta ??= analises[0].iso; condicao ??= analises[0].CONDICAO; chuva = limpar(analises[0].CHUVA) || null; }
    }
    const latitude = normNumero(r.LATITUDE); const longitude = normNumero(r.LONGITUDE);
    const nomePonto = limpar(r.PONTO_NOME);
    const numero = Number(nomePonto.match(/\d+/)?.[0]) || null;
    pontos.push({
      codigo: limpar(r.CODIGO) || `${limpar(r.BALNEARIO)}|${nomePonto}`,
      ponto: nomePonto || 'Ponto sem nome',
      numero,
      balneario: limpar(r.BALNEARIO),
      localizacao: limpar(r.LOCALIZACAO),
      latitude: latitude != null && latitude > -29 && latitude < -26 ? latitude : null,
      longitude: longitude != null && longitude > -50 && longitude < -48 ? longitude : null,
      condicao: normCondicao(condicao),
      ultima_coleta: normData(coleta),
      chuva,
    });
  }
  return pontos.sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.ponto.localeCompare(b.ponto));
}

// Busca o JSON no site do IMA. "buscar" é o fetch (trocado nos testes).
export async function buscarPontosIma({ buscar = fetch, url = IMA_URL, timeoutMs = 45_000 } = {}) {
  let resposta;
  try {
    resposta = await buscar(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'SIGPO-GV/1.0 (prototipo academico; +https://sigpo-gv.onrender.com/balneabilidade)' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'O site do IMA demorou demais para responder.' : 'Não foi possível falar com o site do IMA.');
  }
  if (!resposta.ok) throw new Error(`O site do IMA respondeu com erro (HTTP ${resposta.status}).`);
  const pontos = lerPontosIma(extrairJson(await resposta.text()));
  if (pontos.length < MINIMO_DE_PONTOS) throw new Error(`O IMA devolveu só ${pontos.length} ponto(s) de Florianópolis; o boletim anterior foi mantido.`);
  return pontos;
}
