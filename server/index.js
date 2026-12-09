// Servidor do SIGPO-GV Web.  Uso: npm run dev (desenvolvimento) ou npm start (publicação).
// Os dados operacionais ficam na planilha do Google (veja docs/configuracao.md); a balneabilidade vem do IMA.
import express from 'express';
import cookieSession from 'cookie-session';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iniciarDados, dados, emDemonstracao, modoDosDados } from './dados/index.js';
import { configurarBalneabilidade, iniciarSincronizacaoBalneabilidade } from './balneabilidade/servico.js';
import { registrarContato } from './regras/terminais.js';
import { renderizar, paginaPraia, paginaBalneabilidade, paginaEntrar, sitemap, PAINEL, INICIO_DO_PERFIL, SITE_URL } from './paginas.js';
import rotasPublicas, { rotaSincronizarBalneabilidade } from './rotas/publico.js';
import rotasAuth, { usuarioDaSessao } from './rotas/auth.js';
import rotasAdmin from './rotas/admin.js';
import rotasPainel from './rotas/painel.js';
import rotasGV from './rotas/gv.js';
import rotasTerminal from './rotas/terminal.js';
import rotasPrimeiroAcesso from './rotas/primeiro-acesso.js';
import { ErroHttp } from './regras/validacao.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRODUCAO = process.env.NODE_ENV === 'production';

export function criarApp() {
  const app = express();
  app.set('trust proxy', 1); // no Render, o site fica atrás de um proxy HTTPS
  app.disable('x-powered-by');

  // Cabeçalhos de segurança: o navegador só carrega scripts do próprio site e mapas do OpenStreetMap.
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://*.tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
    });
    next();
  });

  app.use(express.json({ limit: '20kb' }));
  if (PRODUCAO && !process.env.SESSAO_SEGREDO) console.warn('ATENÇÃO: defina SESSAO_SEGREDO; sem ela, todos saem do sistema quando o servidor reinicia.');
  app.use(cookieSession({
    name: 'sigpo',
    keys: [process.env.SESSAO_SEGREDO || crypto.randomBytes(32).toString('hex')],
    httpOnly: true,
    sameSite: 'lax',
    secure: PRODUCAO,
    maxAge: 8 * 60 * 60 * 1000, // 8 horas
  }));

  // Arquivos estáticos (CSS, JS, imagens, fontes, Leaflet).
  const umDia = PRODUCAO ? '1d' : 0;
  app.use('/assets', express.static(path.join(raiz, 'public'), { maxAge: umDia }));
  app.use('/vendor/leaflet', express.static(path.join(raiz, 'node_modules/leaflet/dist'), { maxAge: umDia }));
  app.use('/vendor/fontes/barlow', express.static(path.join(raiz, 'node_modules/@fontsource/barlow/files'), { maxAge: umDia }));
  app.use('/vendor/fontes/barlow-condensed', express.static(path.join(raiz, 'node_modules/@fontsource/barlow-condensed/files'), { maxAge: umDia }));

  // API
  app.use('/api/publico', rotasPublicas);
  app.use('/api/balneabilidade', rotaSincronizarBalneabilidade);
  app.use('/api/auth', rotasAuth);
  app.use('/api/admin', rotasAdmin);
  app.use('/api/painel', rotasPainel);
  app.use('/api/gv', rotasGV);
  app.use('/api/terminal', rotasTerminal);
  app.use('/api/primeiro-acesso', rotasPrimeiroAcesso);
  app.get('/api/status', (req, res) => res.json({ ok: true, dados: modoDosDados(), demonstracao: emDemonstracao() }));
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

  // Para os buscadores
  app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /painel\nDisallow: /api/\nDisallow: /entrar\nDisallow: /primeiro-acesso\nSitemap: ${SITE_URL}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemap()));

  // Páginas
  app.get('/', (req, res) => res.send(renderizar('inicio')));
  app.get('/praias', (req, res) => res.send(renderizar('praias')));
  app.get('/praias/:slug', (req, res) => {
    const html = paginaPraia(req.params.slug);
    if (!html) return res.status(404).send(renderizar('404'));
    res.send(html);
  });
  app.get('/balneabilidade', (req, res) => res.send(paginaBalneabilidade()));
  app.get('/seguranca', (req, res) => res.send(renderizar('seguranca')));
  app.get('/sobre', (req, res) => res.send(renderizar('sobre')));
  app.get('/entrar', async (req, res) => {
    if (await usuarioDaSessao(req)) return res.redirect('/painel');
    res.send(paginaEntrar());
  });
  app.get('/primeiro-acesso', (req, res) => res.send(renderizar('primeiro-acesso')));
  // Área da equipe: cada perfil vai para o seu painel. A permissão de cada página é conferida aqui no servidor.
  app.get('/painel', async (req, res) => {
    const u = await usuarioDaSessao(req);
    if (!u) return res.redirect('/entrar');
    res.redirect(INICIO_DO_PERFIL[u.perfil]);
  });
  app.get('/painel/:pagina', async (req, res, next) => {
    const cfg = PAINEL[req.params.pagina];
    if (!cfg) return next();
    const u = await usuarioDaSessao(req);
    if (!u) return res.redirect('/entrar');
    if (!cfg.perfis.includes(u.perfil)) return res.status(403).send(renderizar('403'));
    res.send(cfg.pagina ? renderizar(cfg.pagina) : renderizar('painel-base', {
      titulo: cfg.titulo, descricao: 'Área da equipe do SIGPO-GV.', menu: 'entrar', restrita: true, semIndice: true, estilos: cfg.mapa ? ['/vendor/leaflet/leaflet.css'] : [],
      scripts: [...(cfg.mapa ? ['/vendor/leaflet/leaflet.js', '/assets/js/mapa.js'] : []), '/assets/js/painel/base.js', `/assets/js/painel/${cfg.js}.js`],
      variaveis: { titulo_pagina: cfg.titulo },
    }));
  });
  app.use((req, res) => res.status(404).send(renderizar('404')));

  // Erros: mensagem clara para o usuário, detalhes só no log do servidor.
  app.use((err, req, res, next) => {
    if (err instanceof ErroHttp) return res.status(err.status).json({ erro: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'Dados enviados em formato inválido.' });
    if (err.indisponivel) {
      console.error('Planilha indisponível:', err.message);
      if (req.path.startsWith('/api')) return res.status(503).json({ erro: 'Não foi possível ler a planilha agora. Tente de novo em instantes.' });
      return res.status(503).send('Não foi possível ler os dados agora. Tente de novo em instantes.');
    }
    console.error(err);
    if (req.path.startsWith('/api')) return res.status(500).json({ erro: 'Erro interno. Tente novamente.' });
    res.status(500).send('Erro interno. Tente novamente.');
  });
  return app;
}

// Liga o servidor (não roda quando os testes importam este arquivo).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const PORTA = Number(process.env.PORT) || 3000;
  const repo = await iniciarDados();
  configurarBalneabilidade({ arquivo: path.resolve(process.env.PASTA_DADOS || 'dados', 'balneabilidade.json'), repo });
  const app = criarApp();
  app.listen(PORTA, async () => {
    console.log(`SIGPO-GV Web em http://localhost:${PORTA}  (dados: ${dados().backend.descricao})`);
    await iniciarSincronizacaoBalneabilidade({ buscarAoIniciar: process.env.IMA_DESLIGADO !== 'sim' });
    if (emDemonstracao()) {
      // Demonstração: os terminais fictícios "avisam" que estão ligados.
      const { TERMINAIS_DEMO } = await import('./dados/demo.js');
      const pingar = () => TERMINAIS_DEMO.forEach((p) => registrarContato(p));
      pingar(); setInterval(pingar, 5 * 60_000).unref();
    }
  });
}
