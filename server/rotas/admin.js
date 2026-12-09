// Rotas da Administração: postos, pessoas e acessos (aba usuarios) e situação do sistema.
// Toda alteração vai direto para a planilha. Senhas viram hash bcrypt aqui no servidor antes de gravar.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { dados } from '../dados/index.js';
import { PRAIAS } from '../dados/catalogo.js';
import { normUsuario, normPerfil } from '../dados/normalizar.js';
import { horaReal } from '../dados/tempo.js';
import { exigirPerfil } from './auth.js';
import { estadoBalneabilidade, sincronizarBalneabilidade } from '../balneabilidade/servico.js';
import { falha, texto, hora as validarHora, usuarioNovo, senhaNova, opcao, posto as validarPosto } from '../regras/validacao.js';

const rotas = Router();
rotas.use(exigirPerfil('admin'));

const PERFIS = ['admin', 'supervisor', 'guarda_vidas'];

// ---------- Postos ----------
rotas.get('/postos', async (req, res) => {
  const s = await dados().obter();
  res.json({ postos: s.postos, praias: PRAIAS });
});

function coordenada(v, nome, min, max) {
  const n = Number(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) falha(400, `${nome} fora de Florianópolis.`);
  return n.toFixed(6);
}

rotas.put('/postos/:codigo', async (req, res) => {
  const s = await dados().obter();
  const p = validarPosto(req.params.codigo, s.postos);
  const b = req.body || {};
  const inicio = validarHora(b.hora_inicio, 'Abertura'); const fim = validarHora(b.hora_fim, 'Fechamento');
  if (fim <= inicio) falha(400, 'O fechamento precisa ser depois da abertura.');
  await dados().salvarPosto(p.codigo, {
    praia: p.slug, nome: texto(b.nome, 'Nome do posto', { max: 60 }), hora_inicio: inicio, hora_fim: fim,
    latitude: String(p.latitude), longitude: String(p.longitude), conferido: p.conferido ? 'sim' : 'não',
  });
  res.json({ ok: true, mensagem: `Posto ${p.codigo} atualizado na planilha.` });
});

// Usado pela tela "Posição dos postos": grava a posição conferida no mapa.
rotas.put('/postos/:codigo/posicao', async (req, res) => {
  const s = await dados().obter();
  const p = validarPosto(req.params.codigo, s.postos);
  const latitude = coordenada(req.body?.latitude, 'Latitude', -28.2, -27.2);
  const longitude = coordenada(req.body?.longitude, 'Longitude', -48.8, -48.2);
  await dados().salvarPosto(p.codigo, { praia: p.slug, nome: p.nome, latitude, longitude, conferido: 'sim', hora_inicio: p.hora_inicio, hora_fim: p.hora_fim });
  res.json({ ok: true, mensagem: `Posição do posto ${p.codigo} gravada.` });
});

// Exporta no mesmo formato de server/catalogo/postos.csv.
rotas.get('/postos.csv', async (req, res) => {
  const s = await dados().obter();
  const linhas = s.postos.map((p) => [p.codigo, p.slug, p.nome, p.tipo, p.sazonal ? 'sim' : 'nao', p.latitude.toFixed(4), p.longitude.toFixed(4), p.conferido ? 'conferida' : 'aproximada', p.observacao || ''].join(';'));
  res.type('text/csv; charset=utf-8').attachment('postos.csv').send(['codigo;praia;posto;tipo;sazonal;latitude;longitude;precisao;observacao', ...linhas].join('\n') + '\n');
});

// ---------- Pessoas e acessos (aba usuarios) ----------
const publico = (u, postos) => ({
  usuario: u.usuario, nome: u.nome, perfil: u.perfil, perfil_valido: Boolean(u.perfil), posto_padrao: u.posto_padrao,
  posto_nome: postos.find((p) => p.codigo === u.posto_padrao) ? `${postos.find((p) => p.codigo === u.posto_padrao).praia}, ${postos.find((p) => p.codigo === u.posto_padrao).nome}` : null,
  ativo: u.ativo, criado_em: u.criado_em, senha_definida: u.senha_hash.startsWith('$2'),
});

rotas.get('/usuarios', async (req, res) => {
  const s = await dados().obter();
  const busca = String(req.query.busca || '').trim().toLowerCase();
  const lista = s.usuarios
    .filter((u) => !req.query.perfil || u.perfil === req.query.perfil)
    .filter((u) => req.query.situacao === 'inativo' ? !u.ativo : req.query.situacao === 'ativo' ? u.ativo : true)
    .filter((u) => !busca || u.usuario.includes(busca) || u.nome.toLowerCase().includes(busca))
    .map((u) => publico(u, s.postos));
  res.json({ usuarios: lista, avisos: dados().estado().avisos });
});

function postoPadrao(valor, postos, perfil) {
  if (!String(valor || '').trim()) {
    if (perfil === 'guarda_vidas') falha(400, 'Escolha o posto de lotação do guarda-vidas.');
    return '';
  }
  return validarPosto(valor, postos, 'Posto de lotação').codigo;
}

rotas.post('/usuarios', async (req, res) => {
  const b = req.body || {};
  const perfil = opcao(normPerfil(b.perfil), 'Perfil', PERFIS);
  const usuario = usuarioNovo(b.usuario, perfil);
  const senha = senhaNova(b.senha, perfil);
  const s = await dados().obter();
  const novo = {
    usuario, nome: texto(b.nome, 'Nome', { max: 80 }), perfil, posto_padrao: postoPadrao(b.posto_padrao, s.postos, perfil),
    senha_hash: await bcrypt.hash(senha, 10), ativo: true, criado_em: horaReal(),
  };
  if (!(await dados().criarUsuario(novo))) falha(409, `O usuário ${usuario} já existe na planilha.`);
  res.status(201).json({ ok: true, mensagem: `Acesso de ${novo.nome} criado. Usuário: ${usuario}.` });
});

async function existente(req) {
  const s = await dados().obter();
  const u = s.usuarios.find((x) => x.usuario === normUsuario(req.params.usuario));
  if (!u) falha(404, 'Usuário não encontrado na planilha.');
  return { s, u };
}

rotas.put('/usuarios/:usuario', async (req, res) => {
  const { s, u } = await existente(req);
  const b = req.body || {};
  const perfil = opcao(normPerfil(b.perfil), 'Perfil', PERFIS);
  if (u.usuario === req.usuario.usuario && perfil !== 'admin') falha(400, 'Você não pode tirar o seu próprio perfil de administração.');
  if (perfil === 'guarda_vidas' && !/^\d{4,8}$/.test(u.usuario)) falha(400, 'Para ser guarda-vidas, o usuário precisa ter de 4 a 8 números. Crie um acesso novo.');
  await dados().atualizarUsuario(u.usuario, { nome: texto(b.nome, 'Nome', { max: 80 }), perfil, posto_padrao: postoPadrao(b.posto_padrao, s.postos, perfil) });
  res.json({ ok: true, mensagem: `Dados de ${u.usuario} atualizados.` });
});

rotas.post('/usuarios/:usuario/ativo', async (req, res) => {
  const { u } = await existente(req);
  const ativo = req.body?.ativo === true;
  if (!ativo && u.usuario === req.usuario.usuario) falha(400, 'Você não pode desativar o seu próprio acesso.');
  await dados().atualizarUsuario(u.usuario, { ativo });
  res.json({ ok: true, mensagem: ativo ? `${u.nome} pode entrar de novo no site e no terminal.` : `${u.nome} não entra mais no site nem registra presença. O histórico continua.` });
});

rotas.post('/usuarios/:usuario/senha', async (req, res) => {
  const { u } = await existente(req);
  if (!u.perfil) falha(400, 'Corrija o perfil deste usuário na planilha antes de trocar a senha.');
  const senha = senhaNova(req.body?.senha, u.perfil);
  await dados().atualizarUsuario(u.usuario, { senha_hash: await bcrypt.hash(senha, 10) });
  res.json({ ok: true, mensagem: `Senha de ${u.usuario} redefinida. Passe a nova senha pessoalmente.` });
});

// ---------- Sistema: planilha, terminal e IMA ----------
rotas.get('/sistema', async (req, res) => {
  const repo = dados();
  let leitura = null;
  try { await repo.obter(); } catch (e) { leitura = e.message; }
  const est = repo.estado();
  res.json({
    planilha: { modo: est.modo, descricao: est.descricao, email_conta_servico: repo.backend.email || null, lido_em: est.lido_em ? horaReal(est.lido_em) : null, erro: leitura || est.erro, avisos: est.avisos, cache_segundos: est.cache_segundos },
    terminal: { chave_configurada: Boolean(process.env.TERMINAL_CHAVE) },
    balneabilidade: { ...estadoBalneabilidade(), agendador_externo: Boolean(process.env.IMA_SINC_CHAVE) },
  });
});

rotas.post('/balneabilidade/sincronizar', async (req, res) => {
  const r = await sincronizarBalneabilidade();
  res.status(r.ok ? 200 : 502).json({ ...r, mensagem: r.ok ? `Boletim do IMA atualizado: ${r.pontos} pontos.` : r.erro });
});

export default rotas;
