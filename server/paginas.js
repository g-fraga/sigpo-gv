// Monta as páginas HTML: cada página em views/paginas/ é encaixada no molde views/molde.html,
// que tem o cabeçalho, o menu e o rodapé. Assim o menu existe em um só arquivo.
// As páginas de balneabilidade e de cada praia já saem do servidor com os pontos do IMA escritos no HTML:
// carregam rápido no celular e os buscadores leem o conteúdo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PRAIAS, REGIOES, praiaPorSlug } from './dados/catalogo.js';
import { emDemonstracao } from './dados/index.js';
import { boletimPublico, pontosDaPraia } from './balneabilidade/servico.js';
import { dataBr } from './dados/tempo.js';
import { CONTAS_DEMO } from './dados/demo.js';

const pastaViews = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../views');
const pastaPublica = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const PRODUCAO = process.env.NODE_ENV === 'production';
export const SITE_URL = (process.env.SITE_URL || 'https://sigpo-gv.onrender.com').replace(/\/$/, '');

// Versão dos arquivos de estilo e script. Entra no endereço (site.css?v=...), então o navegador
// baixa a versão nova logo depois de uma atualização, em vez de usar a cópia antiga guardada.
let versaoCache = null;
function versaoDosArquivos() {
  if (PRODUCAO && versaoCache) return versaoCache;
  const h = crypto.createHash('sha1');
  const percorrer = (pasta) => {
    for (const nome of fs.readdirSync(pasta).sort()) {
      const c = path.join(pasta, nome);
      if (fs.statSync(c).isDirectory()) percorrer(c); else h.update(nome).update(fs.readFileSync(c));
    }
  };
  percorrer(pastaPublica);
  versaoCache = h.digest('hex').slice(0, 10);
  return versaoCache;
}

const MAPA = { scripts: ['/vendor/leaflet/leaflet.js', '/assets/js/mapa.js'], estilos: ['/vendor/leaflet/leaflet.css'] };

// Dados de cada página: título da aba, descrição, item do menu marcado e scripts.
const PAGINAS = {
  inicio: { titulo: 'Praias de Florianópolis agora: guarda-vidas e balneabilidade', descricao: 'Mapa dos postos de guarda-vidas de Florianópolis, quantos estão em cada posto agora, balneabilidade das praias (IMA) e orientações de segurança.', menu: 'inicio', scripts: [...MAPA.scripts, '/assets/js/inicio.js'], estilos: MAPA.estilos, caminho: '/' },
  praias: { titulo: 'Praias e postos de guarda-vidas', descricao: 'As 42 praias de Florianópolis e a Lagoa da Conceição, com os postos de guarda-vidas e a balneabilidade de cada uma.', menu: 'praias', scripts: ['/assets/js/praias.js'], caminho: '/praias' },
  praia: { titulo: 'Praia', descricao: 'Postos de guarda-vidas e balneabilidade.', menu: 'praias', scripts: [...MAPA.scripts, '/assets/js/praia.js'], estilos: MAPA.estilos },
  balneabilidade: { titulo: 'Balneabilidade em Florianópolis: praias próprias para banho hoje', descricao: 'Pontos próprios e impróprios para banho em Florianópolis, praia por praia, segundo o último boletim do IMA (Instituto do Meio Ambiente de Santa Catarina).', menu: 'balneabilidade', scripts: ['/assets/js/balneabilidade.js'], caminho: '/balneabilidade', palavras: 'balneabilidade Florianópolis, praia própria para banho hoje, praias impróprias Florianópolis, IMA balneabilidade, qualidade da água praia' },
  seguranca: { titulo: 'Segurança na praia', descricao: 'Bandeiras, correntes de retorno e o que fazer em uma emergência.', menu: 'seguranca', caminho: '/seguranca' },
  sobre: { titulo: 'Sobre o projeto', descricao: 'O que é o SIGPO-GV Web, como funciona, de onde vêm os dados e como a privacidade é protegida.', menu: 'sobre', caminho: '/sobre' },
  entrar: { titulo: 'Entrar', descricao: 'Acesso da equipe do SIGPO-GV.', menu: 'entrar', scripts: ['/assets/js/entrar.js'], semIndice: true },
  'primeiro-acesso': { titulo: 'Primeiro acesso', descricao: 'Criação do primeiro administrador do SIGPO-GV.', menu: 'entrar', scripts: ['/assets/js/primeiro-acesso.js'], semIndice: true },
  403: { titulo: 'Acesso não permitido', descricao: 'Seu perfil não tem acesso a esta página.', menu: 'entrar', restrita: true, scripts: ['/assets/js/painel/base.js'], semIndice: true },
  posicoes: { titulo: 'Posição dos postos', descricao: 'Ajuste da posição dos postos no mapa.', menu: 'entrar', scripts: [...MAPA.scripts, '/assets/js/painel/base.js', '/assets/js/posicoes.js'], estilos: MAPA.estilos, restrita: true, semIndice: true },
  404: { titulo: 'Página não encontrada', descricao: 'Esta página não existe.', menu: '', semIndice: true },
};

// Páginas da área da equipe: quem pode abrir cada uma. O servidor confere antes de entregar a página,
// e cada API confere de novo (esconder um botão não basta).
const ADM = ['admin']; const OPERACAO = ['admin', 'supervisor']; const GV = ['guarda_vidas'];
export const PAINEL = {
  admin: { titulo: 'Visão geral', perfis: ADM, js: 'visao', mapa: true },
  supervisao: { titulo: 'Visão geral', perfis: ['supervisor'], js: 'visao', mapa: true },
  alertas: { titulo: 'Alertas', perfis: OPERACAO, js: 'alertas' },
  registros: { titulo: 'Registros de presença', perfis: OPERACAO, js: 'registros' },
  revisoes: { titulo: 'Pedidos de revisão', perfis: OPERACAO, js: 'revisoes' },
  escalas: { titulo: 'Escalas', perfis: OPERACAO, js: 'escalas' },
  terminal: { titulo: 'Terminais', perfis: OPERACAO, js: 'terminal' },
  postos: { titulo: 'Postos', perfis: ADM, js: 'postos' },
  usuarios: { titulo: 'Pessoas e acessos', perfis: ADM, js: 'usuarios' },
  sistema: { titulo: 'Planilha e integrações', perfis: ADM, js: 'sistema' },
  posicoes: { perfis: ADM, pagina: 'posicoes' },
  meu: { titulo: 'Início', perfis: GV, js: 'gv-inicio' },
  'minha-escala': { titulo: 'Minha escala', perfis: GV, js: 'gv-escala' },
  'meus-registros': { titulo: 'Meus registros', perfis: GV, js: 'gv-registros' },
  'minhas-revisoes': { titulo: 'Pedidos de revisão', perfis: GV, js: 'gv-revisoes' },
};
export const INICIO_DO_PERFIL = { admin: '/painel/admin', supervisor: '/painel/supervisao', guarda_vidas: '/painel/meu' };

const cache = new Map();
function ler(arquivo) {
  if (PRODUCAO && cache.has(arquivo)) return cache.get(arquivo);
  const txt = fs.readFileSync(path.join(pastaViews, arquivo), 'utf8');
  cache.set(arquivo, txt);
  return txt;
}

export const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON dentro de <script type="application/ld+json">: "<" escapado para não fechar a tag.
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

function cabecalhoExtra(pg) {
  const partes = [];
  if (pg.semIndice) partes.push('<meta name="robots" content="noindex">');
  if (pg.caminho) {
    const url = SITE_URL + pg.caminho;
    partes.push(`<link rel="canonical" href="${escapar(url)}">`, `<meta property="og:url" content="${escapar(url)}">`);
  }
  partes.push('<meta property="og:type" content="website">', '<meta property="og:locale" content="pt_BR">', '<meta property="og:site_name" content="SIGPO-GV">',
    `<meta property="og:title" content="${escapar(pg.titulo)}">`, `<meta property="og:description" content="${escapar(pg.descricao)}">`);
  if (pg.palavras) partes.push(`<meta name="keywords" content="${escapar(pg.palavras)}">`);
  for (const dado of pg.jsonld || []) partes.push(`<script type="application/ld+json">${jsonSeguro(dado)}</script>`);
  return partes.join('\n  ');
}

const FAIXA_REAL = 'Protótipo acadêmico. Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina.';
const FAIXA_DEMO = 'Protótipo acadêmico em modo de teste, com pessoas e registros fictícios. Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina.';

// "brutos": trechos de HTML já montados pelo servidor (com os textos escapados lá dentro).
export function renderizar(nome, extra = {}) {
  const pg = { ...PAGINAS[nome], ...extra };
  let corpo = ler(`paginas/${nome}.html`);
  // Substituições sempre com função: assim um "$" no texto nunca é lido como código de substituição.
  for (const [k, v] of Object.entries(extra.brutos || {})) corpo = corpo.replaceAll(`{{{${k}}}}`, () => v);
  for (const [k, v] of Object.entries(extra.variaveis || {})) corpo = corpo.replaceAll(`{{${k}}}`, () => escapar(v));
  const estilos = (pg.estilos || []).map((h) => `<link rel="stylesheet" href="${h}">`).join('\n  ');
  const scripts = (pg.scripts || []).map((s) => `<script src="${s}" defer></script>`).join('\n  ');
  // A área da equipe tem um molde próprio (menu lateral, sem o menu do site público).
  return ler(pg.restrita ? 'molde-painel.html' : 'molde.html')
    .replace('{{titulo}}', () => escapar(pg.titulo))
    .replace('{{descricao}}', () => escapar(pg.descricao))
    .replace('{{cabecalho-extra}}', () => cabecalhoExtra(pg))
    .replace('{{estilos}}', () => estilos)
    .replace('{{scripts}}', () => scripts)
    .replace('{{corpo-classe}}', pg.restrita ? 'restrita' : 'publica')
    .replace('{{faixa}}', () => (emDemonstracao() ? FAIXA_DEMO : FAIXA_REAL))
    .replace('{{conteudo}}', () => corpo)
    .replace(`data-menu="${pg.menu}"`, `data-menu="${pg.menu}" aria-current="page"`)
    .replace(/(["'(])(\/assets\/[^"'?)\s]+)(?=["')])/g, `$1$2?v=${versaoDosArquivos()}`);
}

// ---------- Balneabilidade no HTML ----------
const ROTULO_AGUA = { propria: 'Própria', impropria: 'Imprópria', suspensa: 'Sem classificação', indefinida: 'Sem classificação' };
const ICONE_AGUA = {
  propria: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  impropria: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  suspensa: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};
const classeAgua = (c) => (c === 'indefinida' ? 'suspensa' : c);
export const seloAgua = (c) => `<span class="agua agua-${classeAgua(c)}">${ICONE_AGUA[classeAgua(c)]}${ROTULO_AGUA[c]}</span>`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function itemPonto(p, { mostrarBalneario = false } = {}) {
  const busca = [p.balneario, p.praia_nome, p.ponto, p.localizacao].filter(Boolean).join(' ');
  const coleta = p.ultima_coleta ? `Coleta de ${dataBr(p.ultima_coleta)}${p.coleta_antiga ? ' (coleta antiga)' : ''}` : 'Data da coleta não informada';
  return `<li class="ponto-agua" data-condicao="${classeAgua(p.condicao)}" data-regiao="${escapar(p.regiao_id)}" data-busca="${escapar(busca)}">
            <div class="ponto-agua-topo">${seloAgua(p.condicao)}<strong>${escapar(p.ponto)}${mostrarBalneario ? `, ${escapar(p.balneario)}` : ''}</strong></div>
            ${p.localizacao ? `<span class="ponto-agua-local">${escapar(p.localizacao)}</span>` : ''}<small class="ponto-agua-data">${escapar(coleta)}</small>
          </li>`;
}

function contagemAgua(pontos) {
  const pr = pontos.filter((p) => p.condicao === 'propria').length;
  const im = pontos.filter((p) => p.condicao === 'impropria').length;
  const outros = pontos.length - pr - im;
  return [pr && plural(pr, 'próprio', 'próprios'), im && plural(im, 'impróprio', 'impróprios'), outros && plural(outros, 'sem classificação', 'sem classificação')].filter(Boolean).join(', ');
}

// Agrupa os pontos por região e, dentro dela, por praia (na ordem do catálogo, norte → sul).
export function gruposDeBalneabilidade(pontos) {
  const ordemPraia = new Map(PRAIAS.map((p) => [p.slug, p.ordem]));
  return REGIOES.map((r) => {
    const daRegiao = pontos.filter((p) => p.regiao_id === r.id);
    const porLugar = new Map();
    for (const p of daRegiao) {
      const chave = p.praia || 'ima:' + p.balneario;
      if (!porLugar.has(chave)) porLugar.set(chave, { slug: p.praia, nome: p.praia_nome || p.balneario, pontos: [] });
      porLugar.get(chave).pontos.push(p);
    }
    const lugares = [...porLugar.values()].sort((a, b) => (ordemPraia.get(a.slug) ?? 999) - (ordemPraia.get(b.slug) ?? 999) || a.nome.localeCompare(b.nome));
    return { ...r, lugares, total: daRegiao.length };
  }).filter((g) => g.total);
}

function listaBalneabilidade(pontos) {
  return gruposDeBalneabilidade(pontos).map((g) => `<section class="agua-regiao" data-regiao="${g.id}" aria-labelledby="regiao-${g.id}">
      <h2 id="regiao-${g.id}">${escapar(g.nome)}</h2>
      ${g.lugares.map((l) => `<article class="agua-praia">
        <header class="agua-praia-topo">
          <h3>${l.slug ? `<a href="/praias/${encodeURIComponent(l.slug)}">${escapar(l.nome)}</a>` : escapar(l.nome)}</h3>
          <p>${escapar(contagemAgua(l.pontos))}</p>
        </header>
        <ul class="pontos-agua">
          ${l.pontos.map((p) => itemPonto(p)).join('\n          ')}
        </ul>
      </article>`).join('\n      ')}
    </section>`).join('\n    ');
}

// Faixa com um traço por ponto de coleta, do norte ao continente: dá para ver a cidade inteira de uma vez.
function tiraDaCosta(pontos) {
  const ordenados = gruposDeBalneabilidade(pontos).flatMap((g) => g.lugares.flatMap((l) => l.pontos));
  return `<div class="tira-costa" aria-hidden="true">${ordenados.map((p) => `<i class="t-${classeAgua(p.condicao)}"></i>`).join('')}</div>`;
}

export function resumoBalneabilidadeHtml(b) {
  if (!b.boletim) {
    return `<p class="agua-sem-dado">O boletim do IMA ainda não foi carregado por este site. Consulte o <a href="${escapar(b.fonte.url)}">site oficial do IMA</a>.</p>`;
  }
  const { proprias, improprias, suspensas } = b.resumo;
  return `<dl class="agua-numeros">
        <div class="n-propria"><dt>pontos próprios para banho</dt><dd>${proprias}</dd></div>
        <div class="n-impropria"><dt>pontos impróprios para banho</dt><dd>${improprias}</dd></div>
        ${suspensas ? `<div class="n-suspensa"><dt>sem classificação</dt><dd>${suspensas}</dd></div>` : ''}
      </dl>
      ${tiraDaCosta(b.pontos)}
      <p class="agua-data">Coletas até <strong>${dataBr(b.boletim.coleta_mais_recente)}</strong>. Cada ponto mostra a data da própria coleta. Boletim buscado no IMA em ${dataBr(b.boletim.buscado_em)} às ${escapar(String(b.boletim.buscado_em).slice(11, 16))}.</p>`;
}

const avisosHtml = (avisos) => avisos.map((a) => `<p class="aviso aviso-atencao">${escapar(a)}</p>`).join('');
const seloFonte = (fonte) => `<p class="selo-fonte"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5c3 4 5 6.6 5 9.2A5 5 0 0 1 5 11.7c0-2.6 2-5.2 5-9.2z" fill="currentColor"/></svg>Fonte oficial: <a href="${escapar(fonte.url)}">${escapar(fonte.nome)}</a></p>`;

export function paginaBalneabilidade() {
  const b = boletimPublico();
  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'WebPage', name: 'Balneabilidade das praias de Florianópolis', url: SITE_URL + '/balneabilidade', inLanguage: 'pt-BR',
    description: PAGINAS.balneabilidade.descricao, ...(b.boletim?.coleta_mais_recente ? { dateModified: b.boletim.coleta_mais_recente } : {}),
    about: { '@type': 'City', name: 'Florianópolis', containedInPlace: { '@type': 'State', name: 'Santa Catarina' } },
    isBasedOn: { '@type': 'Dataset', name: 'Monitoramento de balneabilidade de Santa Catarina', url: b.fonte.url, creator: { '@type': 'GovernmentOrganization', name: b.fonte.nome, url: b.fonte.url } },
  }];
  return renderizar('balneabilidade', {
    jsonld,
    brutos: {
      resumo: resumoBalneabilidadeHtml(b), avisos: avisosHtml(b.avisos), fonte: seloFonte(b.fonte),
      lista: b.pontos.length ? listaBalneabilidade(b.pontos) : '',
      regioes: REGIOES.map((r) => `<option value="${r.id}">${escapar(r.nome)}</option>`).join(''),
    },
  });
}

// Bloco "Balneabilidade (IMA)" da página de cada praia.
function blocoAguaDaPraia(praia, b) {
  const pontos = pontosDaPraia(praia.slug, b);
  if (!b.boletim) return `<p>O boletim do IMA ainda não foi carregado por este site.</p>${seloFonte(b.fonte)}`;
  if (!pontos.length) {
    return `<p class="agua-praia-vazia">O IMA não tem ponto de coleta nesta praia. Sem análise, não dá para dizer se a água está própria para banho.</p>
      <p><a class="link" href="/balneabilidade">Ver as praias monitoradas</a></p>${seloFonte(b.fonte)}`;
  }
  const im = pontos.filter((p) => p.condicao === 'impropria').length;
  const frase = im === 0 ? 'Todos os pontos analisados desta praia estão próprios para banho.'
    : im === pontos.length ? 'Todos os pontos analisados desta praia estão impróprios para banho.'
      : 'Parte da praia está imprópria para banho: confira o trecho onde você vai entrar.';
  return `<p class="agua-frase agua-frase-${im ? (im === pontos.length ? 'impropria' : 'misto') : 'propria'}">${frase}</p>
      <ul class="pontos-agua">${pontos.map((p) => itemPonto(p)).join('')}</ul>
      ${avisosHtml(b.avisos)}
      <p class="agua-nota">Depois de chuva forte, evite o banho perto de rios, canais e saídas de água da chuva.</p>
      ${seloFonte(b.fonte)}`;
}

export function paginaPraia(slug) {
  const praia = praiaPorSlug(slug);
  if (!praia) return null;
  const b = boletimPublico();
  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'Beach', name: praia.nome, url: `${SITE_URL}/praias/${slug}`,
    address: { '@type': 'PostalAddress', addressLocality: 'Florianópolis', addressRegion: 'SC', addressCountry: 'BR' },
    containedInPlace: { '@type': 'City', name: 'Florianópolis' },
  }];
  return renderizar('praia', {
    titulo: `${praia.nome}: guarda-vidas e balneabilidade`,
    descricao: `${praia.nome} (${praia.regiao}, Florianópolis): guarda-vidas no posto agora e balneabilidade segundo o IMA.`,
    caminho: `/praias/${slug}`, jsonld,
    variaveis: { praia: praia.nome, regiao: praia.regiao, slug },
    brutos: { agua: blocoAguaDaPraia(praia, b) },
  });
}

export function paginaEntrar() {
  const contas = emDemonstracao() ? `<div>
          <h2>Contas de teste</h2>
          <p>O site está sem a planilha do Google, usando dados fictícios. Clique em uma conta para preencher o formulário.</p>
          <ul class="contas">${CONTAS_DEMO.filter((c, i) => i < 3).map((c) => `<li><button type="button" data-usuario="${escapar(c.usuario)}" data-senha="${escapar(c.senha)}"><strong>${escapar(c.nome.replace(/ \(.*\)$/, ''))}</strong><span>${c.perfil === 'admin' ? 'Pessoas e acessos, postos, escalas e integrações.' : c.perfil === 'supervisor' ? 'Presença do dia, alertas, registros e pedidos de revisão.' : 'A própria escala, os próprios registros e pedidos de revisão.'}</span><code>${escapar(c.usuario)} / ${escapar(c.senha)}</code></button></li>`).join('')}</ul>
        </div>` : `<div>
          <h2>Quem tem acesso</h2>
          <p>As contas são criadas pela administração do SIGPO-GV. Guarda-vidas entram com o mesmo usuário e senha que digitam no terminal do posto.</p>
          <p>Esqueceu a senha? Peça à administração para redefinir. A senha nunca é enviada por e-mail nem fica gravada: o sistema guarda só um código (hash) dela.</p>
        </div>`;
  return renderizar('entrar', { brutos: { contas } });
}

// Para os buscadores: páginas públicas e a página de cada praia.
export function sitemap() {
  const urls = ['/', '/praias', '/balneabilidade', '/seguranca', '/sobre', ...PRAIAS.map((p) => `/praias/${p.slug}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
}
