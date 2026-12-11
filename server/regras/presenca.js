// Regras de presença: transformam escala + registros da planilha em "quem está em cada posto agora".
// Um registro prova o momento em que o guarda-vidas passou pelo terminal, não que ele continua lá.
// Por isso a situação é sempre "a última informação recebida", com o horário dela.
// Sem nenhuma informação do posto hoje, o site diz "Sem atualização" (nunca "sem guarda-vidas").
import { agora as agoraFloripa, horaParaMin, minParaHora, horaReal } from '../dados/tempo.js';
import { contatosDosTerminais, ONLINE_MS, MEMORIA_MS } from './terminais.js';

export const TOLERANCIA_MIN = 10; // minutos depois da abertura do posto antes de virar pendência

// Aplica as correções: uma linha com "corrige" substitui a original; uma anulação só cancela.
export function registrosEfetivos(registros) {
  const substituidos = new Set(registros.filter((r) => r.corrige).map((r) => r.corrige));
  return registros.filter((r) => !substituidos.has(r.id) && r.tipo !== 'anulacao');
}

// Situação de um registro na lista da supervisão: válido, corrigido (substituído) ou anulação.
export function situacaoDosRegistros(registros) {
  const porQuem = new Map();
  for (const r of registros) if (r.corrige) porQuem.set(r.corrige, r.id);
  return (r) => (porQuem.has(r.id) ? { situacao: 'corrigido', corrigido_por: porQuem.get(r.id) } : { situacao: r.tipo === 'anulacao' ? 'anulacao' : 'valido', corrigido_por: null });
}

export function escalaDoDia(escalas, data) {
  const porPosto = new Map();
  for (const e of escalas) {
    if (e.data !== data) continue;
    const x = porPosto.get(e.posto) || { usuarios: [], previsto: 0 };
    if (e.usuario && !x.usuarios.includes(e.usuario)) x.usuarios.push(e.usuario);
    x.previsto = Math.max(x.previsto, e.previsto || 0);
    porPosto.set(e.posto, x);
  }
  return porPosto;
}

// Monta a situação de todos os postos (ou de uma região/praia) no horário atual.
export function situacaoDosPostos(s, { agora = agoraFloripa(), regiao = null, praia = null } = {}) {
  const efetivos = registrosEfetivos(s.registros).filter((r) => r.data === agora.data && r.ms <= agora.ms + 60_000);
  const ultimo = new Map();        // pessoa → último registro de hoje
  const ultimoNoPosto = new Map(); // posto → último registro de hoje
  for (const r of efetivos) { ultimo.set(r.usuario, r); if (r.posto) ultimoNoPosto.set(r.posto, r); }
  const nomes = new Map(s.usuarios.map((u) => [u.usuario, u.nome]));
  const escala = escalaDoDia(s.escalas, agora.data);
  const contatos = contatosDosTerminais(s.registros);

  const postos = s.postos
    .filter((p) => (!regiao || p.regiao_id === regiao) && (!praia || p.slug === praia))
    .map((p) => montarPosto(p, { escala: escala.get(p.codigo), ultimo, ultimoNoPosto, nomes, contatoMs: contatos.get(p.codigo) || 0, agora }));
  return { relogio: { data: agora.data, hhmm: agora.hhmm }, postos };
}

function montarPosto(p, { escala, ultimo, ultimoNoPosto, nomes, contatoMs, agora }) {
  const escalados = escala?.usuarios || [];
  const previsto = escala?.previsto || escalados.length || null;
  const abertura = horaParaMin(p.hora_inicio); const fechamento = horaParaMin(p.hora_fim);
  const emHorario = agora.minutos >= abertura && agora.minutos < fechamento;

  const pessoas = escalados.map((u) => ({ usuario: u, nome: nomes.get(u) || u, escalado: true, ...situacaoDaPessoa(ultimo.get(u), p.codigo, abertura, agora.minutos) }));
  for (const [u, r] of ultimo) {
    if (r.tipo === 'entrada' && r.posto === p.codigo && !escalados.includes(u)) {
      pessoas.push({ usuario: u, nome: nomes.get(u) || u, escalado: false, chave: 'presentes', rotulo: 'No posto, fora da escala', desde: r.hora });
    }
  }
  const contagem = { escalados: escalados.length, presentes: 0, pendentes: 0, aguardando: 0, sairam: 0, transito: 0 };
  for (const x of pessoas) contagem[x.chave] = (contagem[x.chave] || 0) + 1;

  // De quando é a informação mostrada?
  // - terminal com contato há menos de 15 min: vale o horário atual;
  // - terminal que parou de responder: vale o horário do último contato ("sem sinal");
  // - posto sem terminal: vale o último registro do dia (correção ou registro manual).
  const temTerminal = contatoMs > 0 && agora.ms - contatoMs < MEMORIA_MS;
  const online = temTerminal && agora.ms - contatoMs <= ONLINE_MS;
  const registroHoje = ultimoNoPosto.get(p.codigo);
  let atualizado = null; let semSinal = false; let temInfo = false;
  if (online) { atualizado = agora.hhmm; temInfo = true; }
  else if (temTerminal) {
    semSinal = true;
    const quando = horaReal(contatoMs);
    atualizado = quando.slice(0, 10) === agora.data ? quando.slice(11, 16) : `${quando.slice(8, 10)}/${quando.slice(5, 7)} ${quando.slice(11, 16)}`;
  } else if (registroHoje) { atualizado = registroHoje.hora; temInfo = true; }

  let status = 'fechado';
  if (emHorario) {
    if (semSinal || !temInfo) status = 'sem_atualizacao';
    else if (contagem.presentes === 0) status = 'sem_efetivo';
    else if (previsto && contagem.presentes < previsto) status = 'reduzido';
    else status = 'completo';
  }

  return {
    id: p.codigo, codigo: p.codigo, numero: p.numero, nome: p.nome, tipo: p.tipo, sazonal: p.sazonal, conferido: p.conferido, precisao: p.conferido ? 'conferida' : 'aproximada',
    observacao: p.observacao, praia: p.praia, slug: p.slug, regiao_id: p.regiao_id, regiao: p.regiao,
    latitude: p.latitude, longitude: p.longitude, previsto, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
    terminal: temTerminal, online: temTerminal ? online : null, ultimo_contato: contatoMs ? horaReal(contatoMs) : null,
    em_horario: emHorario, status, atualizado, sem_sinal: semSinal, sem_informacao: emHorario && !temInfo && !semSinal,
    ...contagem, pessoas, abre_pendencia_em: minParaHora(abertura + TOLERANCIA_MIN), fechamento,
  };
}

function situacaoDaPessoa(reg, posto, abertura, minutos) {
  if (!reg) {
    if (minutos >= abertura + TOLERANCIA_MIN) return { chave: 'pendentes', rotulo: 'Confirmação pendente', desde: minParaHora(abertura) };
    return { chave: 'aguardando', rotulo: 'Turno ainda não começou', desde: minParaHora(abertura) };
  }
  if (reg.tipo === 'saida') return { chave: 'sairam', rotulo: 'Saiu do posto', desde: reg.hora };
  if (reg.posto !== posto) return { chave: 'transito', rotulo: `Registrado em outro posto (${reg.posto})`, desde: reg.hora, outro_posto: reg.posto };
  return { chave: 'presentes', rotulo: reg.origem === 'terminal' ? 'Confirmado no terminal' : 'Confirmado (registro manual)', desde: reg.hora };
}

// Versão pública: só o que pode sair (nunca nomes, usuários ou pendências internas).
const CAMPOS_PUBLICOS = ['id', 'nome', 'tipo', 'sazonal', 'precisao', 'observacao', 'praia', 'slug', 'regiao_id', 'regiao', 'latitude', 'longitude', 'previsto',
  'presentes', 'hora_inicio', 'hora_fim', 'em_horario', 'status', 'atualizado', 'sem_sinal', 'sem_informacao'];
export function paraPublico(posto) {
  return Object.fromEntries(CAMPOS_PUBLICOS.map((c) => [c, posto[c]]));
}
