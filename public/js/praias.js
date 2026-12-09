// Lista de praias com filtro por nome e por região.
(() => {
  const { api, esc, selo, seloAgua } = window.SIGPO;
  const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let dados = null; let regiao = '';

  // Resumo do IMA para a praia: "Própria", "Imprópria" ou "2 de 8 pontos impróprios".
  function aguaDaPraia(p) {
    if (!p.agua) return '<span class="agua-sem">Sem ponto do IMA</span>';
    if (!p.agua.improprias) return seloAgua('propria');
    if (p.agua.improprias === p.agua.pontos) return seloAgua('impropria');
    return `${seloAgua('impropria')} <small class="agua-parcial">${p.agua.improprias} de ${p.agua.pontos} pontos</small>`;
  }

  function desenhar() {
    const termo = semAcento(document.getElementById('filtro-nome').value);
    const lista = dados.praias.filter((p) => (!regiao || p.regiao_id === regiao) && (!termo || semAcento(p.nome).includes(termo)));
    document.getElementById('tabela').innerHTML = lista.map((p) => `<tr>
      <td><a href="/praias/${encodeURIComponent(p.slug)}">${esc(p.nome)}</a></td>
      <td>${esc(p.regiao)}, ${p.postos ? `${p.postos} ${p.postos === 1 ? 'posto' : 'postos'}` : 'sem posto'}</td>
      <td class="num">${!p.postos ? '–' : p.status === 'fechado' ? 'Fora do horário' : p.sem_atualizacao && !p.no_posto ? 'Sem atualização' : p.previstos ? `${p.no_posto} de ${p.previstos} previstos` : `${p.no_posto} no posto`}</td>
      <td>${selo(p.status)}</td>
      <td>${aguaDaPraia(p)}</td>
    </tr>`).join('');
    document.getElementById('vazio').hidden = lista.length > 0;
  }

  document.getElementById('filtro-nome').addEventListener('input', () => dados && desenhar());
  document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => {
    regiao = b.dataset.regiao;
    document.querySelectorAll('.abas button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (dados) desenhar();
  }));

  async function carregar() {
    try {
      dados = await api('/api/publico/situacao');
      document.getElementById('agora').textContent = `Situação às ${dados.relogio.hhmm}. Balneabilidade pelo último boletim do IMA.`;
      desenhar();
    } catch (e) { document.getElementById('agora').textContent = e.message; }
  }
  carregar();
  setInterval(carregar, 60_000);
})();
