// Login, logout e controle de acesso.
// O servidor lê a aba "usuarios", confere a senha com bcrypt e guarda só o usuário num cookie assinado
// (cookie-session, httpOnly, secure no site publicado). A senha em texto nunca é gravada nem vai para o log.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { dados, modoDosDados, emDemonstracao } from '../dados/index.js';
import { agora } from '../dados/tempo.js';
import { normUsuario } from '../dados/normalizar.js';

const rotas = Router();

// Limite contra tentativa e erro: guarda quantos erros cada chave (IP ou usuário) teve na janela.
export function criarLimitador({ maximo, janelaMs }) {
  const erros = new Map();
  const atual = (chave) => {
    const t = erros.get(chave);
    if (t && Date.now() - t.inicio > janelaMs) { erros.delete(chave); return null; }
    return t;
  };
  return {
    bloqueado: (chave) => (atual(chave)?.n || 0) >= maximo,
    erro: (chave) => { const t = atual(chave); if (t) t.n++; else erros.set(chave, { inicio: Date.now(), n: 1 }); },
    limpar: (chave) => erros.delete(chave),
    zerar: () => erros.clear(),
  };
}
export const limitePorIp = criarLimitador({ maximo: 10, janelaMs: 10 * 60_000 });
export const limitePorUsuario = criarLimitador({ maximo: 5, janelaMs: 15 * 60_000 });

// Hash de uma senha qualquer: comparar com ele quando o usuário não existe deixa o tempo de resposta igual.
const HASH_FALSO = bcrypt.hashSync('senha-que-nao-existe', 10);
export async function senhaConfere(usuario, senha) {
  const hash = usuario?.senha_hash?.startsWith('$2') ? usuario.senha_hash : HASH_FALSO;
  const ok = await bcrypt.compare(String(senha), hash);
  return Boolean(usuario && ok && hash !== HASH_FALSO);
}

export async function usuarioDaSessao(req) {
  const login = req.session?.usuario;
  if (!login) return null;
  const s = await dados().obter();
  const u = s.usuarios.find((x) => x.usuario === login);
  if (!u || !u.ativo || !u.perfil) return null; // desativado na planilha: perde o acesso na hora
  return { usuario: u.usuario, nome: u.nome, perfil: u.perfil, posto_padrao: u.posto_padrao };
}

// Middleware: só deixa passar quem está logado e tem um dos perfis indicados.
export function exigirPerfil(...perfis) {
  return async (req, res, next) => {
    const u = await usuarioDaSessao(req);
    if (!u) return res.status(401).json({ erro: 'Faça login para continuar.' });
    if (perfis.length && !perfis.includes(u.perfil)) return res.status(403).json({ erro: 'Seu perfil não tem acesso a esta função.' });
    req.usuario = u;
    next();
  };
}

rotas.post('/entrar', async (req, res) => {
  const ip = req.ip;
  const usuario = normUsuario(req.body?.usuario);
  const senha = String(req.body?.senha || '');
  if (!usuario || !senha) return res.status(400).json({ erro: 'Informe usuário e senha.' });
  if (limitePorIp.bloqueado(ip) || limitePorUsuario.bloqueado(usuario)) {
    return res.status(429).json({ erro: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.' });
  }
  const s = await dados().obter();
  const u = s.usuarios.find((x) => x.usuario === usuario);
  const confere = await senhaConfere(u, senha);
  if (!confere || !u.ativo || !u.perfil) {
    limitePorIp.erro(ip); limitePorUsuario.erro(usuario);
    return res.status(401).json({ erro: 'Usuário ou senha incorretos.' }); // mesma mensagem em todos os casos, de propósito
  }
  limitePorUsuario.limpar(usuario);
  req.session.usuario = u.usuario;
  res.json({ nome: u.nome, perfil: u.perfil });
});

rotas.post('/sair', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

rotas.get('/eu', async (req, res) => {
  const u = await usuarioDaSessao(req);
  if (!u) return res.status(401).json({ erro: 'Não autenticado.' });
  const { data, hhmm } = agora();
  res.json({ ...u, relogio: { data, hhmm }, modo: modoDosDados(), demonstracao: emDemonstracao() });
});

export default rotas;
