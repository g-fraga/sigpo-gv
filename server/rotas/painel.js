// Rotas da Supervisão e da Administração: visão do dia, registros, correções, alertas,
// pedidos de revisão, escalas e terminais. Tudo lido e gravado na planilha.
// Regra: ausência de registro nunca vira falta automática; a supervisão verifica antes.
import { Router } from 'express';
import crypto from 'node:crypto';
import { dados } from '../dados/index.js';
import { REGIOES, PRAIAS } from '../dados/catalogo.js';
import { normUsuario } from '../dados/normalizar.js';
import { agora, horaReal, somaDias, paraMs } from '../dados/tempo.js';
import { situacaoDosPostos, situacaoDosRegistros, escalaDoDia } from '../regras/presenca.js';
import { contatosDosTerminais, versaoDoTerminal, ONLINE_MS } from '../regras/terminais.js';
import { exigirPerfil } from './auth.js';
import { falha, texto, opcao, data as validarData, hora as validarHora, regiao as validarRegiao, posto as validarPosto } from '../regras/validacao.js';

const rotas = Router();
rotas.use(exigirPerfil('admin', 'supervisor'));

export const MOTIVOS_REVISAO = {
  horario: 'Horário incorreto', tipo: 'Entrada e saída trocadas', posto: 'Posto incorreto',
  nao_reconhece: 'Não reconheço o registro', ausente: 'Registro ausente', outro: 'Outro motivo',
};
const novoId = (prefixo) => prefixo + crypto.randomBytes(5).toString('hex').toUpperCase();
const nomeDoPosto = (postos, codigo) => { const p = postos.find((x) => x.codigo === codigo); return p ? `${p.praia}, ${p.nome}` : (codigo || '—'); };

rotas.get('/opcoes', async (req, res) => {
  const s = await dados().obter();
  res.json({
    regioes: REGIOES,
    praias: PRAIAS.map((p) => ({ slug: p.slug, nome: p.nome, regiao_id: p.regiao_id })),
    postos: s.postos.map((p) => ({ codigo: p.codigo, numero: p.numero, nome: p.nome, praia: p.praia, slug: p.slug, regiao_id: p.regiao_id })),
    guarda_vidas: s.usuarios.filter((u) => u.perfil === 'guarda_vidas').map((u) => ({ usuario: u.usuario, nome: u.nome, posto_padrao: u.posto_padrao, ativo: u.ativo })),
  });
});

// Alertas do momento, calculados a partir da planilha (nada é gravado).
function calcularAlertas(s, postos) {
  const alertas = [];
  for (const p of postos.filter((x) => x.em_horario)) {
    for (const pe of p.pessoas.filter((x) => x.chave === 'pendentes')) {
      alertas.push({ tipo: 'pendente', tom: 'perigo', posto: p.codigo, titulo: `Confirmação pendente: ${pe.nome}`, detalhe: `${p.praia}, ${p.nome}. Escalado e sem registro desde a abertura (${pe.desde}). Confirme com o posto antes de qualquer providência.` });
    }
    if (p.sem_sinal) alertas.push({ tipo: 'sem_sinal', tom: 'atencao', posto: p.codigo, titulo: `Terminal sem sinal: ${p.praia}, ${p.nome}`, detalhe: `Último contato às ${p.atualizado}. Registros feitos sem internet chegam quando o sinal voltar.` });
    else if (p.previsto && !p.sem_informacao && p.presentes < p.previsto) {
      alertas.push({ tipo: 'abaixo', tom: p.presentes === 0 ? 'perigo' : 'atencao', posto: p.codigo, titulo: `Efetivo abaixo do previsto: ${p.praia}, ${p.nome}`, detalhe: `${p.presentes} de ${p.previsto} guarda-vidas confirmados no posto.` });
    }
  }
  const abertos = s.pedidos.filter((x) => x.situacao === 'aberto').length;
  if (abertos) alertas.push({ tipo: 'revisao', tom: 'info', titulo: abertos === 1 ? '1 pedido de revisão aguardando análise' : `${abertos} pedidos de revisão aguardando análise`, detalhe: 'Abra "Pedidos de revisão" para responder.', link: '/painel/revisoes' });
  for (const aviso of dados().estado().avisos) alertas.push({ tipo: 'planilha', tom: 'info', titulo: 'Aviso da planilha', detalhe: aviso });
  const ordem = { perigo: 0, atencao: 1, info: 2 };
  return alertas.sort((a, b) => ordem[a.tom] - ordem[b.tom]);
}

rotas.get('/visao', async (req, res) => {
  const s = await dados().obter();
  const regiao = validarRegiao(req.query.regiao);
  const { relogio, postos } = situacaoDosPostos(s, { regiao, praia: req.query.praia || null });
  const emHorario = postos.filter((p) => p.em_horario);
  const resumo = {
    postos: postos.length, em_horario: emHorario.length,
    presentes: postos.reduce((t, p) => t + p.presentes, 0), escalados: postos.reduce((t, p) => t + p.escalados, 0),
    previstos: postos.reduce((t, p) => t + (p.previsto || 0), 0), pendentes: postos.reduce((t, p) => t + p.pendentes, 0),
    sem_atualizacao: emHorario.filter((p) => p.status === 'sem_atualizacao').length,
    abaixo: emHorario.filter((p) => ['reduzido', 'sem_efetivo'].includes(p.status)).length,
  };
  res.json({ relogio, resumo, postos, alertas: calcularAlertas(s, postos).slice(0, 8), regioes: REGIOES });
});

// ---------- Registros ----------
rotas.get('/registros', async (req, res) => {
  const s = await dados().obter();
  const hoje = agora().data;
  const de = req.query.de ? validarData(req.query.de) : (req.query.data ? validarData(req.query.data) : hoje);
  const ate = req.query.ate ? validarData(req.query.ate) : de;
  if (ate < de) falha(400, 'A data final deve ser igual ou posterior à inicial.');
  if (somaDias(de, 31) < ate) falha(400, 'Escolha um período de até 31 dias.');
  const usuario = req.query.usuario ? normUsuario(req.query.usuario) : null;
  const situacao = situacaoDosRegistros(s.registros);
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u.nome]));
  const lista = s.registros
    .filter((r) => r.data >= de && r.data <= ate)
    .filter((r) => !req.query.posto || r.posto === req.query.posto)
    .filter((r) => !usuario || r.usuario === usuario)
    .filter((r) => !req.query.origem || r.origem === req.query.origem)
    .map((r) => ({
      id: r.id, data: r.data, hora: r.hora, usuario: r.usuario, nome: nomes.get(r.usuario) || 'Usuário fora da planilha', posto: r.posto, posto_nome: nomeDoPosto(s.postos, r.posto),
      tipo: r.tipo, origem: r.origem, justificativa: r.justificativa, corrige: r.corrige || null, autor: r.autor ? (nomes.get(r.autor) || r.autor) : null, ...situacao(r),
    }))
    .reverse();
  res.json({ de, ate, registros: lista });
});

function horarioPassado(dia, hhmm) {
  const hoje = agora();
  if (dia > hoje.data || (dia === hoje.data && hhmm > hoje.hhmm)) falha(400, 'O horário informado ainda não chegou.');
  if (dia < somaDias(hoje.data, -30)) falha(400, 'Só é possível lançar registros dos últimos 30 dias.');
}

rotas.post('/registros/manual', async (req, res) => {
  const s = await dados().obter();
  const b = req.body || {};
  const usuario = normUsuario(b.usuario);
  const u = s.usuarios.find((x) => x.usuario === usuario);
  if (!u) falha(400, 'Escolha o guarda-vidas.');
  const p = validarPosto(b.posto, s.postos);
  const dia = validarData(b.data); const hh = validarHora(b.hora);
  horarioPassado(dia, hh);
  const tipo = opcao(b.tipo, 'Tipo', ['entrada', 'saida']);
  const justificativa = texto(b.justificativa, 'Justificativa', { min: 10, max: 400 });
  await dados().anexarRegistro({ data_hora: `${dia} ${hh}:00`, usuario, posto: p.codigo, tipo, origem: 'correcao', justificativa, id: novoId('C'), autor: req.usuario.usuario });
  res.status(201).json({ ok: true, mensagem: `Registro de ${tipo === 'entrada' ? 'entrada' : 'saída'} lançado para ${u.nome}. A linha ficou na planilha com a justificativa.` });
});

// Correção: grava uma linha nova que substitui (ou anula) a original. A original continua na planilha.
rotas.post('/registros/:id/correcao', async (req, res) => {
  const s = await dados().obter();
  const original = s.registros.find((r) => r.id === req.params.id);
  if (!original) falha(404, 'Registro não encontrado.');
  if (original.tipo === 'anulacao') falha(400, 'Uma anulação não pode ser corrigida.');
  if (s.registros.some((r) => r.corrige === original.id)) falha(409, 'Este registro já foi corrigido. Corrija a versão mais nova.');
  const b = req.body || {};
  const justificativa = texto(b.justificativa, 'Justificativa', { min: 10, max: 400 });
  const acao = opcao(b.acao, 'Ação', ['corrigir', 'anular']);
  let linha;
  if (acao === 'anular') {
    linha = { data_hora: original.data_hora, usuario: original.usuario, posto: original.posto, tipo: 'anulacao' };
  } else {
    const hh = validarHora(b.hora || original.hora);
    horarioPassado(original.data, hh);
    linha = { data_hora: `${original.data} ${hh}:00`, usuario: original.usuario, posto: validarPosto(b.posto || original.posto, s.postos).codigo, tipo: opcao(b.tipo || original.tipo, 'Tipo', ['entrada', 'saida']) };
  }
  await dados().anexarRegistro({ ...linha, origem: 'correcao', justificativa, id: novoId('C'), corrige: original.id, autor: req.usuario.usuario });
  res.status(201).json({ ok: true, mensagem: acao === 'anular' ? 'Registro anulado. A linha original continua na planilha.' : 'Correção gravada como uma linha nova. A original continua na planilha.' });
});

// ---------- Alertas ----------
rotas.get('/alertas', async (req, res) => {
  const s = await dados().obter();
  const { relogio, postos } = situacaoDosPostos(s, { regiao: validarRegiao(req.query.regiao) });
  res.json({ relogio, alertas: calcularAlertas(s, postos) });
});

// ---------- Pedidos de revisão ----------
rotas.get('/revisoes', async (req, res) => {
  const s = await dados().obter();
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u.nome]));
  const pedidos = s.pedidos
    .filter((p) => !req.query.situacao || p.situacao === req.query.situacao)
    .map((p) => {
      const r = s.registros.find((x) => x.id === p.registro);
      return {
        ...p, _i: undefined, nome: nomes.get(p.usuario) || p.usuario, posto_nome: nomeDoPosto(s.postos, p.posto), motivo_texto: MOTIVOS_REVISAO[p.motivo] || p.motivo,
        registro_info: r ? { data: r.data, hora: r.hora, tipo: r.tipo, posto: r.posto } : null, respondido_por_nome: p.respondido_por ? (nomes.get(p.respondido_por) || p.respondido_por) : null,
      };
    })
    .sort((a, b) => (a.situacao === 'aberto' ? 0 : 1) - (b.situacao === 'aberto' ? 0 : 1) || String(b.criado_em).localeCompare(String(a.criado_em)));
  res.json({ motivos: MOTIVOS_REVISAO, pedidos });
});

rotas.post('/revisoes/:id/resposta', async (req, res) => {
  const s = await dados().obter();
  const pedido = s.pedidos.find((p) => p.id === req.params.id);
  if (!pedido) falha(404, 'Pedido não encontrado.');
  if (pedido.situacao !== 'aberto') falha(409, 'Este pedido já foi respondido.');
  const b = req.body || {};
  const decisao = opcao(b.decisao, 'Decisão', ['aceito', 'recusado']);
  const resposta = texto(b.resposta, 'Resposta', { min: 10, max: 400 });
  if (decisao === 'aceito') {
    const original = pedido.registro ? s.registros.find((r) => r.id === pedido.registro) : null;
    const justificativa = `Pedido de revisão ${pedido.id} aceito: ${resposta}`;
    const base = { origem: 'correcao', justificativa, id: novoId('C'), autor: req.usuario.usuario, usuario: pedido.usuario };
    if (pedido.motivo === 'ausente' || !original) {
      const hh = validarHora(b.hora || pedido.hora_informada, 'Horário do registro');
      const dia = pedido.data || agora().data;
      horarioPassado(dia, hh);
      await dados().anexarRegistro({ ...base, data_hora: `${dia} ${hh}:00`, posto: validarPosto(b.posto || pedido.posto, s.postos).codigo, tipo: opcao(b.tipo || 'entrada', 'Tipo', ['entrada', 'saida']) });
    } else if (s.registros.some((r) => r.corrige === original.id)) {
      falha(409, 'O registro deste pedido já foi corrigido por outra pessoa. Recuse informando isso ou confira em Registros.');
    } else if (pedido.motivo === 'nao_reconhece') {
      await dados().anexarRegistro({ ...base, data_hora: original.data_hora, posto: original.posto, tipo: 'anulacao', corrige: original.id });
    } else {
      const hh = validarHora(b.hora || pedido.hora_informada || original.hora);
      horarioPassado(original.data, hh);
      const tipo = b.tipo || (pedido.motivo === 'tipo' ? (original.tipo === 'entrada' ? 'saida' : 'entrada') : original.tipo);
      await dados().anexarRegistro({ ...base, data_hora: `${original.data} ${hh}:00`, posto: validarPosto(b.posto || original.posto, s.postos).codigo, tipo: opcao(tipo, 'Tipo', ['entrada', 'saida']), corrige: original.id });
    }
  }
  await dados().atualizarPedido(pedido.id, { situacao: decisao, resposta, respondido_por: req.usuario.usuario, respondido_em: horaReal() });
  res.json({ ok: true, mensagem: decisao === 'aceito' ? 'Pedido aceito e correção gravada na planilha.' : 'Pedido recusado. O guarda-vidas vê a resposta no painel dele.' });
});

// ---------- Escalas ----------
rotas.get('/escalas', async (req, res) => {
  const s = await dados().obter();
  const dia = req.query.data ? validarData(req.query.data) : agora().data;
  const regiao = validarRegiao(req.query.regiao);
  const escala = escalaDoDia(s.escalas, dia);
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u]));
  const postos = s.postos.filter((p) => !regiao || p.regiao_id === regiao).map((p) => {
    const e = escala.get(p.codigo);
    return {
      codigo: p.codigo, numero: p.numero, nome: p.nome, praia: p.praia, regiao_id: p.regiao_id, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
      previsto: e?.previsto || null, usuarios: (e?.usuarios || []).map((u) => ({ usuario: u, nome: nomes.get(u)?.nome || 'Fora da planilha', ativo: nomes.get(u)?.ativo ?? false })),
      lotacao: s.usuarios.filter((u) => u.perfil === 'guarda_vidas' && u.ativo && u.posto_padrao === p.codigo).map((u) => u.usuario),
    };
  });
  res.json({ data: dia, postos, guarda_vidas: s.usuarios.filter((u) => u.perfil === 'guarda_vidas' && u.ativo).map((u) => ({ usuario: u.usuario, nome: u.nome, posto_padrao: u.posto_padrao })) });
});

rotas.put('/escalas', async (req, res) => {
  const s = await dados().obter();
  const b = req.body || {};
  const dia = validarData(b.data);
  if (dia < somaDias(agora().data, -7)) falha(400, 'Escalas de mais de 7 dias atrás não podem ser alteradas.');
  const p = validarPosto(b.posto, s.postos);
  const ativos = new Set(s.usuarios.filter((u) => u.perfil === 'guarda_vidas' && u.ativo).map((u) => u.usuario));
  const usuarios = [...new Set((Array.isArray(b.usuarios) ? b.usuarios : []).map(normUsuario))];
  for (const u of usuarios) if (!ativos.has(u)) falha(400, `O usuário ${u} não é um guarda-vidas ativo.`);
  const previsto = b.previsto === '' || b.previsto == null ? null : Number(b.previsto);
  if (previsto != null && (!Number.isInteger(previsto) || previsto < 0 || previsto > 30)) falha(400, 'Previsto: um número de 0 a 30.');
  const linhas = usuarios.length ? usuarios.map((u) => ({ usuario: u, previsto: previsto ?? '' })) : (previsto ? [{ usuario: '', previsto }] : []);
  await dados().substituirEscala(dia, p.codigo, linhas);
  res.json({ ok: true, mensagem: `Escala de ${p.praia}, ${p.nome} em ${dia.split('-').reverse().join('/')} gravada na planilha.` });
});

// Monta a escala do dia a partir da lotação (posto_padrao) nos postos que ainda não têm escala.
rotas.post('/escalas/gerar', async (req, res) => {
  const s = await dados().obter();
  const dia = validarData(req.body?.data);
  if (dia < agora().data) falha(400, 'Só é possível gerar escalas de hoje em diante.');
  const escala = escalaDoDia(s.escalas, dia);
  let postos = 0; let pessoas = 0;
  for (const p of s.postos) {
    if (escala.has(p.codigo)) continue;
    const lotados = s.usuarios.filter((u) => u.perfil === 'guarda_vidas' && u.ativo && u.posto_padrao === p.codigo);
    if (!lotados.length) continue;
    await dados().substituirEscala(dia, p.codigo, lotados.map((u) => ({ usuario: u.usuario, previsto: lotados.length })));
    postos++; pessoas += lotados.length;
  }
  res.json({ ok: true, mensagem: postos ? `Escala gerada pela lotação em ${postos} posto(s), com ${pessoas} pessoa(s).` : 'Nenhum posto sem escala tem guarda-vidas lotado.' });
});

// ---------- Terminais ----------
rotas.get('/terminais', async (req, res) => {
  const s = await dados().obter();
  const contatos = contatosDosTerminais(s.registros);
  const hoje = agora();
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u.nome]));
  const terminais = [...contatos].map(([codigo, ms]) => {
    const p = s.postos.find((x) => x.codigo === codigo);
    return {
      codigo, numero: p?.numero ?? null, posto: p ? `${p.praia}, ${p.nome}` : codigo, online: hoje.ms - ms <= ONLINE_MS, ultimo_contato: horaReal(ms), versao: versaoDoTerminal(codigo),
      registros_hoje: s.registros.filter((r) => r.origem === 'terminal' && r.posto === codigo && r.data === hoje.data).length,
    };
  }).sort((a, b) => paraMs(b.ultimo_contato) - paraMs(a.ultimo_contato));
  const ultimos = s.registros.filter((r) => r.origem === 'terminal').slice(-15).reverse()
    .map((r) => ({ data: r.data, hora: r.hora, usuario: r.usuario, nome: nomes.get(r.usuario) || r.usuario, tipo: r.tipo, posto: nomeDoPosto(s.postos, r.posto) }));
  res.json({ chave_configurada: Boolean(process.env.TERMINAL_CHAVE), terminais, ultimos });
});

export default rotas;
