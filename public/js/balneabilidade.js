// Página de balneabilidade: a lista já vem pronta do servidor; aqui só filtramos na hora,
// sem carregar nada de novo (rápido no celular). Os filtros vão para o endereço, para poder compartilhar.
(() => {
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const form = document.getElementById('filtros');
  const busca = document.getElementById('busca');
  const regiao = document.getElementById('regiao');
  const abas = [...form.querySelectorAll('[data-situacao]')];
  const itens = [...document.querySelectorAll('.ponto-agua')].map((el) => ({ el, busca: semAcento(el.dataset.busca), condicao: el.dataset.condicao, regiao: el.dataset.regiao }));
  const contagem = document.getElementById('contagem');
  const vazio = document.getElementById('vazio');
  if (!itens.length) { form.hidden = true; return; }
  let situacao = '';

  function aplicar() {
    const termos = semAcento(busca.value).split(/\s+/).filter(Boolean);
    let visiveis = 0; let improprios = 0;
    for (const i of itens) {
      const mostra = (!regiao.value || i.regiao === regiao.value) && (!situacao || i.condicao === situacao) && termos.every((t) => i.busca.includes(t));
      i.el.hidden = !mostra;
      if (mostra) { visiveis++; if (i.condicao === 'impropria') improprios++; }
    }
    // Esconde praias e regiões que ficaram sem nenhum ponto visível.
    document.querySelectorAll('.agua-praia').forEach((p) => { p.hidden = !p.querySelector('.ponto-agua:not([hidden])'); });
    document.querySelectorAll('.agua-regiao').forEach((r) => { r.hidden = !r.querySelector('.agua-praia:not([hidden])'); });
    vazio.hidden = visiveis > 0;
    contagem.textContent = visiveis === itens.length
      ? `${itens.length} pontos de coleta em Florianópolis.`
      : `${visiveis} de ${itens.length} pontos de coleta${visiveis && !situacao ? `, ${improprios} ${improprios === 1 ? 'impróprio' : 'impróprios'}` : ''}.`;
    const params = new URLSearchParams();
    if (busca.value.trim()) params.set('q', busca.value.trim());
    if (regiao.value) params.set('regiao', regiao.value);
    if (situacao) params.set('situacao', situacao);
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
  }

  function escolherSituacao(valor) {
    situacao = valor;
    abas.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.situacao === valor)));
  }

  // Filtros vindos do endereço (?q=ingleses&regiao=N&situacao=impropria).
  const inicial = new URLSearchParams(location.search);
  busca.value = inicial.get('q') || '';
  if ([...regiao.options].some((o) => o.value === inicial.get('regiao'))) regiao.value = inicial.get('regiao');
  if (['propria', 'impropria'].includes(inicial.get('situacao'))) escolherSituacao(inicial.get('situacao'));

  busca.addEventListener('input', aplicar);
  regiao.addEventListener('change', aplicar);
  abas.forEach((b) => b.addEventListener('click', () => { escolherSituacao(b.dataset.situacao); aplicar(); }));
  form.addEventListener('submit', (e) => { e.preventDefault(); aplicar(); });
  aplicar();
})();
