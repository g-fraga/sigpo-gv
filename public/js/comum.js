// Funções usadas em todas as páginas.
(() => {
  // Menu no celular: abre e fecha.
  const botao = document.querySelector('.menu-botao');
  const menu = document.getElementById('menu');
  if (botao && menu) {
    botao.addEventListener('click', () => {
      const aberto = menu.classList.toggle('aberto');
      botao.setAttribute('aria-expanded', String(aberto));
      botao.textContent = aberto ? 'Fechar' : 'Menu';
    });
  }

  // Busca dados na API e devolve o JSON. Em caso de erro, lança uma mensagem legível.
  async function api(caminho, opcoes = {}) {
    const resp = await fetch(caminho, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      ...opcoes,
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    });
    let dados = null;
    try { dados = await resp.json(); } catch { /* resposta sem JSON */ }
    if (!resp.ok) throw new Error(dados?.erro || 'Não foi possível falar com o servidor. Tente novamente.');
    return dados;
  }

  // Protege textos vindos do servidor antes de colocá-los no HTML.
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const STATUS = {
    completo: 'Efetivo completo',
    reduzido: 'Efetivo reduzido',
    sem_efetivo: 'Sem guarda-vidas no momento',
    sem_atualizacao: 'Sem atualização',
    fechado: 'Fora do horário',
    sem_posto: 'Sem posto cadastrado',
  };
  const selo = (status) => `<span class="selo selo-${status}">${STATUS[status]}</span>`;

  // Frase curta sobre a atualização de um posto.
  function frasePosto(p) {
    if (!p.em_horario) return `Funciona das ${p.hora_inicio} às ${p.hora_fim}.`;
    if (p.sem_sinal) return `Sem atualização desde ${p.atualizado}. O terminal do posto está sem sinal.`;
    if (!p.atualizado) return 'Sem registro de presença hoje: não sabemos quantos guarda-vidas estão no posto.';
    return `Atualizado às ${p.atualizado}.`;
  }

  // "2 de 3" quando há previsão para o dia; só "2" quando a escala não informa o previsto.
  const textoEfetivo = (p) => {
    if (!p.em_horario) return '–';
    if (p.sem_informacao) return '?';
    return p.previsto ? `${p.presentes} de ${p.previsto}` : String(p.presentes);
  };

  // Balneabilidade (IMA): sempre ícone + texto, nunca só a cor.
  const AGUA = { propria: 'Própria', impropria: 'Imprópria', suspensa: 'Sem classificação', indefinida: 'Sem classificação' };
  const ICONE_AGUA = {
    propria: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    impropria: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    suspensa: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  };
  const classeAgua = (c) => (c === 'propria' || c === 'impropria' ? c : 'suspensa');
  const seloAgua = (c) => `<span class="agua agua-${classeAgua(c)}">${ICONE_AGUA[classeAgua(c)]}${AGUA[c] || AGUA.suspensa}</span>`;
  const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

  window.SIGPO = { api, esc, STATUS, selo, frasePosto, textoEfetivo, AGUA, seloAgua, classeAgua, dataBr };
})();
