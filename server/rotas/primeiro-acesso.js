// Primeiro acesso: cria o primeiro administrador pela própria página do site (/primeiro-acesso),
// para quem não tem computador para rodar o script scripts/criar-admin.js.
// Só funciona quando as duas condições valem:
//   1. a variável PRIMEIRO_ACESSO_CODIGO está definida no Render (é o código que você digita na tela);
//   2. a aba "usuarios" ainda não tem nenhum administrador ativo.
// Depois de criar o administrador, a tela se desliga sozinha. Apague a variável no Render em seguida.
import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { dados } from '../dados/index.js';
import { horaReal } from '../dados/tempo.js';
import { criarLimitador } from './auth.js';
import { falha, texto, usuarioNovo, senhaNova } from '../regras/validacao.js';

const rotas = Router();
const limite = criarLimitador({ maximo: 5, janelaMs: 15 * 60_000 });

async function disponivel() {
  if (!process.env.PRIMEIRO_ACESSO_CODIGO) return false;
  const s = await dados().obter();
  return !s.usuarios.some((u) => u.perfil === 'admin' && u.ativo);
}

rotas.get('/', async (req, res) => res.json({ disponivel: await disponivel() }));

rotas.post('/', async (req, res) => {
  if (!(await disponivel())) falha(410, 'O primeiro acesso já foi feito (ou não está ligado). Entre pela Área da equipe.');
  if (limite.bloqueado(req.ip)) falha(429, 'Muitas tentativas. Aguarde 15 minutos.');
  const b = req.body || {};
  const recebido = crypto.createHash('sha256').update(String(b.codigo || '')).digest();
  const esperado = crypto.createHash('sha256').update(process.env.PRIMEIRO_ACESSO_CODIGO).digest();
  if (!crypto.timingSafeEqual(recebido, esperado)) { limite.erro(req.ip); falha(401, 'Código de primeiro acesso incorreto.'); }
  const usuario = usuarioNovo(b.usuario, 'admin');
  const senha = senhaNova(b.senha, 'admin');
  if (senha !== String(b.confirmacao || '')) falha(400, 'A confirmação não é igual à senha.');
  const ok = await dados().criarUsuario({
    usuario, nome: texto(b.nome, 'Nome', { max: 80 }), perfil: 'admin', posto_padrao: '', senha_hash: await bcrypt.hash(senha, 10), ativo: true, criado_em: horaReal(),
  });
  if (!ok) falha(409, `O usuário ${usuario} já existe na planilha. Escolha outro.`);
  res.status(201).json({ ok: true, mensagem: 'Administrador criado. Agora apague a variável PRIMEIRO_ACESSO_CODIGO no Render e entre pela Área da equipe.' });
});

export default rotas;
