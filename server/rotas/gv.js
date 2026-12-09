// Rotas do guarda-vidas: só os próprios dados. O usuário vem da sessão, nunca do navegador.
import { Router } from 'express';
import crypto from 'node:crypto';
import { dados } from '../dados/index.js';
import { agora, horaReal, somaDias } from '../dados/tempo.js';
import { situacaoDosPostos, situacaoDosRegistros, escalaDoDia } from '../regras/presenca.js';
import { exigirPerfil } from './auth.js';
import { MOTIVOS_REVISAO } from './painel.js';
import { falha, texto, opcao, data as validarData, hora as validarHora } from '../regras/validacao.js';

const rotas = Router();
rotas.use(exigirPerfil('guarda_vidas'));

const nomeDoPosto = (postos, codigo) => { const p = postos.find((x) => x.codigo === codigo); return p ? `${p.praia}, ${p.nome}` : (codigo || '—'); };

function postoNoDia(s, usuario, dia) {
  for (const [codigo, e] of escalaDoDia(s.escalas, dia)) if (e.usuarios.includes(usuario)) return codigo;
  return null;
}

rotas.get('/inicio', async (req, res) => {
  const s = await dados().obter();
  const relogio = agora();
  const eu = req.usuario;
  const codigoHoje = postoNoDia(s, eu.usuario, relogio.data);
  let hoje = null; let presenca = null; const avisos = [];
  if (codigoHoje) {
    const { postos } = situacaoDosPostos(s, { agora: relogio });
    const p = postos.find((x) => x.codigo === codigoHoje);
    if (p) {
      hoje = { posto: `${p.praia}, ${p.nome}`, regiao: p.regiao, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim };
      const pe = p.pessoas.find((x) => x.usuario === eu.usuario);
      if (pe) presenca = { situacao: pe.chave, texto: pe.rotulo, desde: pe.desde };
      if (p.sem_sinal) avisos.push({ tipo: 'terminal', texto: `O terminal do seu posto está sem sinal desde ${p.atualizado}. Registros feitos sem internet aparecem quando o sinal voltar.` });
    }
  }
  const meus = s.registros.filter((r) => r.usuario === eu.usuario);
  const situacao = situacaoDosRegistros(s.registros);
  const recentes = meus.slice(-5).reverse().map((r) => ({ data: r.data, hora: r.hora, tipo: r.tipo, origem: r.origem, posto: nomeDoPosto(s.postos, r.posto), ...situacao(r) }));
  const pedidos = s.pedidos.filter((p) => p.usuario === eu.usuario);
  for (const p of pedidos.filter((x) => x.situacao !== 'aberto' && String(x.respondido_em) >= somaDias(relogio.data, -7))) {
    avisos.push({ tipo: 'revisao', texto: `Seu pedido de revisão ${p.id} foi ${p.situacao}.`, link: '/painel/minhas-revisoes' });
  }
  const abertos = pedidos.filter((x) => x.situacao === 'aberto').length;
  if (abertos) avisos.push({ tipo: 'pendente', texto: abertos === 1 ? '1 pedido de revisão aguardando a supervisão.' : `${abertos} pedidos de revisão aguardando a supervisão.`, link: '/painel/minhas-revisoes' });
  res.json({ relogio: { data: relogio.data, hhmm: relogio.hhmm }, eu: { ...eu, posto: eu.posto_padrao ? nomeDoPosto(s.postos, eu.posto_padrao) : null }, hoje, presenca, recentes, avisos });
});

rotas.get('/escala', async (req, res) => {
  const s = await dados().obter();
  const hoje = agora().data;
  const de = somaDias(hoje, -14); const ate = somaDias(hoje, 30);
  const dias = [];
  for (const e of s.escalas) {
    if (e.usuario !== req.usuario.usuario || e.data < de || e.data > ate) continue;
    const p = s.postos.find((x) => x.codigo === e.posto);
    dias.push({ data: e.data, posto: p ? p.nome : e.posto, praia: p?.praia || '', regiao: p?.regiao || '', hora_inicio: p?.hora_inicio || '', hora_fim: p?.hora_fim || '' });
  }
  dias.sort((a, b) => a.data.localeCompare(b.data));
  res.json({ hoje, dias });
});

rotas.get('/registros', async (req, res) => {
  const s = await dados().obter();
  const hoje = agora().data;
  const de = req.query.de ? validarData(req.query.de) : somaDias(hoje, -6);
  const ate = req.query.ate ? validarData(req.query.ate) : hoje;
  if (ate < de) falha(400, 'A data final deve ser igual ou posterior à inicial.');
  const situacao = situacaoDosRegistros(s.registros);
  const emRevisao = new Set(s.pedidos.filter((p) => p.situacao === 'aberto' && p.registro).map((p) => p.registro));
  const registros = s.registros
    .filter((r) => r.usuario === req.usuario.usuario && r.data >= de && r.data <= ate)
    .map((r) => ({ id: r.id, data: r.data, hora: r.hora, tipo: r.tipo, origem: r.origem, justificativa: r.justificativa, posto: nomeDoPosto(s.postos, r.posto), em_revisao: emRevisao.has(r.id), ...situacao(r) }))
    .reverse();
  res.json({ de, ate, registros });
});

rotas.get('/revisoes', async (req, res) => {
  const s = await dados().obter();
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u.nome]));
  const pedidos = s.pedidos.filter((p) => p.usuario === req.usuario.usuario).map((p) => {
    const r = s.registros.find((x) => x.id === p.registro);
    return {
      id: p.id, motivo: p.motivo, motivo_texto: MOTIVOS_REVISAO[p.motivo] || p.motivo, texto: p.texto, situacao: p.situacao, resposta: p.resposta,
      data: p.data, hora_informada: p.hora_informada, criado_em: p.criado_em, respondido_em: p.respondido_em,
      respondido_por: p.respondido_por ? (nomes.get(p.respondido_por) || p.respondido_por) : null, posto: nomeDoPosto(s.postos, p.posto),
      registro: r ? { data: r.data, hora: r.hora, tipo: r.tipo } : null,
    };
  }).reverse();
  res.json({ motivos: MOTIVOS_REVISAO, pedidos });
});

rotas.post('/revisoes', async (req, res) => {
  const s = await dados().obter();
  const b = req.body || {};
  const hoje = agora().data;
  const eu = req.usuario.usuario;
  const motivo = opcao(b.motivo, 'Motivo', Object.keys(MOTIVOS_REVISAO));
  const justificativa = texto(b.justificativa, 'Justificativa', { min: 15, max: 600 });
  const horaInformada = b.hora ? validarHora(b.hora, 'Horário correto') : '';
  let registro = ''; let posto; let dia;
  if (motivo === 'ausente') {
    dia = validarData(b.data, 'Data');
    if (dia > hoje || dia < somaDias(hoje, -30)) falha(400, 'Informe uma data dos últimos 30 dias.');
    if (!horaInformada) falha(400, 'Informe o horário em que você digitou a senha no terminal.');
    posto = postoNoDia(s, eu, dia) || req.usuario.posto_padrao;
    if (!posto) falha(400, 'Não encontramos escala sua nesse dia. Procure a supervisão.');
  } else {
    // O registro precisa ser da própria pessoa: o usuário vem da sessão.
    const r = s.registros.find((x) => x.id === String(b.registro_id || '') && x.usuario === eu);
    if (!r) falha(404, 'Registro não encontrado entre os seus.');
    if (situacaoDosRegistros(s.registros)(r).situacao !== 'valido') falha(400, 'Este registro já foi corrigido; não é possível pedir revisão dele.');
    if (r.data < somaDias(hoje, -30)) falha(400, 'Só é possível pedir revisão de registros dos últimos 30 dias.');
    const aberto = s.pedidos.find((p) => p.registro === r.id && p.situacao === 'aberto');
    if (aberto) falha(409, `Já existe um pedido aberto para este registro (${aberto.id}).`);
    if (motivo === 'horario' && !horaInformada) falha(400, 'Informe o horário correto.');
    registro = r.id; posto = r.posto; dia = r.data;
  }
  const id = 'R' + crypto.randomBytes(4).toString('hex').toUpperCase();
  await dados().anexarPedido({ id, criado_em: horaReal(), usuario: eu, registro, data: dia, posto, motivo, texto: justificativa, hora_informada: horaInformada, situacao: 'aberto' });
  res.status(201).json({ ok: true, id, mensagem: `Pedido ${id} enviado. A supervisão vai analisar e você acompanha a resposta aqui.` });
});

export default rotas;
