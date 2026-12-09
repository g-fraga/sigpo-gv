// Terminal de presença (ESP32 + teclado + LCD) conversando direto com o site.
// O guarda-vidas digita usuário e senha; o terminal envia por HTTPS para cá; o servidor confere com a
// aba "usuarios" (bcrypt) e grava a linha em "registros". A lista de senhas não fica no ESP32.
//
//   POST /api/terminal/registrar  { posto, usuario, senha, id?, quando?, tipo? }   cabeçalho X-Terminal-Chave
//   POST /api/terminal/ping       { posto, versao? }                                cabeçalho X-Terminal-Chave
//
// TERMINAL_CHAVE (variável de ambiente) é a chave do terminal; sem ela as duas rotas ficam desligadas.
// As respostas trazem uma mensagem curta, sem acento, que cabe no LCD de 16 colunas.
import { Router } from 'express';
import crypto from 'node:crypto';
import { dados } from '../dados/index.js';
import { horaReal, agoraMs } from '../dados/tempo.js';
import { normUsuario, normPosto, normTipo } from '../dados/normalizar.js';
import { registrosEfetivos } from '../regras/presenca.js';
import { registrarContato } from '../regras/terminais.js';
import { criarLimitador, senhaConfere } from './auth.js';

const rotas = Router();
export const limiteTerminalUsuario = criarLimitador({ maximo: 5, janelaMs: 15 * 60_000 });
export const limiteTerminalPosto = criarLimitador({ maximo: 30, janelaMs: 10 * 60_000 });
const REPETICAO_MS = 60_000;        // mesmo usuário de novo em menos de 1 minuto: devolve o registro anterior
const ATRASO_MAXIMO_MS = 48 * 3600_000; // registro guardado sem internet: aceita até 48 h depois

const resumo = (txt) => String(txt).normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 16);
const primeiroNome = (nome) => resumo(String(nome).split(/\s+/)[0] || '');

function chaveConfere(req) {
  const esperada = process.env.TERMINAL_CHAVE;
  if (!esperada) return null;
  const recebida = String(req.get('X-Terminal-Chave') || '');
  const a = crypto.createHash('sha256').update(recebida).digest();
  const b = crypto.createHash('sha256').update(esperada).digest();
  return crypto.timingSafeEqual(a, b);
}

// Confere a chave e o posto em todas as rotas do terminal.
rotas.use(async (req, res, next) => {
  const ok = chaveConfere(req);
  if (ok === null) return res.status(503).json({ ok: false, erro: 'desligado', mensagem: 'Terminal desligado' });
  if (!ok) return res.status(401).json({ ok: false, erro: 'chave', mensagem: 'Chave invalida' });
  const s = await dados().obter();
  const posto = s.postos.find((p) => p.codigo === normPosto(req.body?.posto));
  if (!posto) return res.status(400).json({ ok: false, erro: 'posto', mensagem: 'Posto desconhecido' });
  req.posto = posto;
  registrarContato(posto.codigo, agoraMs(), { versao: String(req.body?.versao || '').slice(0, 20) || null });
  next();
});

rotas.post('/ping', (req, res) => {
  const ms = agoraMs();
  res.json({ ok: true, posto: req.posto.codigo, hora: horaReal(ms), epoch: Math.floor(ms / 1000) });
});

// Uma pessoa por vez: evita que dois envios quase juntos virem entrada e saída.
const filas = new Map();
function emFila(chave, fn) {
  const anterior = filas.get(chave) || Promise.resolve();
  const atual = anterior.catch(() => {}).then(fn);
  filas.set(chave, atual);
  atual.finally(() => { if (filas.get(chave) === atual) filas.delete(chave); }).catch(() => {});
  return atual;
}

// Horário do registro: o do terminal (quando ele guardou sem internet) se for plausível; senão, o do servidor.
function horarioDoRegistro(quando, agora) {
  let ms = null;
  if (quando != null && quando !== '') {
    const n = Number(quando);
    ms = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(quando);
  }
  if (ms && ms <= agora + 2 * 60_000 && ms >= agora - ATRASO_MAXIMO_MS) return ms;
  return agora;
}

rotas.post('/registrar', async (req, res) => {
  const b = req.body || {};
  const posto = req.posto.codigo;
  const usuario = normUsuario(b.usuario);
  const senha = String(b.senha ?? '');
  if (!usuario || !senha) return res.status(400).json({ ok: false, erro: 'dados', mensagem: 'Digite usuario' });
  if (limiteTerminalUsuario.bloqueado(usuario) || limiteTerminalPosto.bloqueado(posto)) {
    return res.status(429).json({ ok: false, erro: 'bloqueado', mensagem: 'Aguarde 15 min' });
  }
  const s = await dados().obter();
  const u = s.usuarios.find((x) => x.usuario === usuario);
  if (!(await senhaConfere(u, senha))) {
    limiteTerminalUsuario.erro(usuario); limiteTerminalPosto.erro(posto);
    return res.status(401).json({ ok: false, erro: 'senha', mensagem: 'Usuario ou senha' });
  }
  if (!u.ativo) return res.status(403).json({ ok: false, erro: 'inativo', mensagem: 'Usuario inativo' });
  limiteTerminalUsuario.limpar(usuario);

  const resultado = await emFila(usuario, async () => {
    const atual = await dados().obter();
    const agora = agoraMs();
    // O id criado no ESP32 impede que o mesmo registro entre duas vezes quando ele reenvia.
    const idTerminal = /^[0-9A-Fa-f]{8,32}$/.test(String(b.id || '')) ? 'T' + String(b.id).toUpperCase() : null;
    const ja = idTerminal && atual.registros.find((r) => r.id === idTerminal);
    if (ja) return { status: 200, repetido: true, tipo: ja.tipo, hora: ja.hora };

    const ms = horarioDoRegistro(b.quando, agora);
    const dataHora = horaReal(ms);
    const doDia = registrosEfetivos(atual.registros).filter((r) => r.usuario === usuario && r.data === dataHora.slice(0, 10) && r.ms <= ms);
    const ultimo = doDia.at(-1);
    const pedido = normTipo(b.tipo);
    if (ultimo && ms - ultimo.ms < REPETICAO_MS && (!pedido || pedido === ultimo.tipo)) {
      return { status: 200, repetido: true, tipo: ultimo.tipo, hora: ultimo.hora };
    }
    const tipo = pedido === 'entrada' || pedido === 'saida' ? pedido : (ultimo?.tipo === 'entrada' ? 'saida' : 'entrada');
    const id = idTerminal || 'T' + crypto.randomBytes(5).toString('hex').toUpperCase();
    await dados().anexarRegistro({ data_hora: dataHora, usuario, posto, tipo, origem: 'terminal', id });
    return { status: 201, repetido: false, tipo, hora: dataHora.slice(11, 16), atrasado: agora - ms > 5 * 60_000 };
  });

  const palavra = resultado.tipo === 'entrada' ? 'ENTRADA' : 'SAIDA';
  res.status(resultado.status).json({
    ok: true, ...resultado, nome: primeiroNome(u.nome), posto,
    mensagem: resultado.repetido ? `JA FEITO ${resultado.hora}` : `${palavra} ${resultado.hora}`,
  });
});

export default rotas;
