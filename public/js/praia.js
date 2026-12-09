// Página de uma praia: resumo dos guarda-vidas (ao lado do bloco de balneabilidade, que já vem do servidor),
// um cartão por posto e o mapa da praia. Os postos atualizam sozinhos a cada minuto.
(() => {
  const { api, esc, selo, frasePosto, textoEfetivo } = window.SIGPO;
  const { criarMapa, marcarPostos, atualizarMarcadores } = window.SIGPO.mapa;
  const slug = document.getElementById('praia').dataset.slug;
  let mapa = null; let marcadores = null;

  function cartao(p) {
    let nota = '';
    if (p.tipo === 'avancado') nota = 'Posto avançado, sem terminal: o efetivo é confirmado pela supervisão.';
    if (p.sem_sinal) nota = `O terminal deste posto está sem sinal desde ${p.atualizado}. Os registros feitos sem internet chegam quando o sinal voltar.`;
    const extras = [p.observacao, p.sazonal ? 'Funciona só na alta temporada.' : '', p.precisao !== 'conferida' ? 'Posição no mapa aproximada.' : '']
      .filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('');
    const efetivo = p.em_horario && !p.sem_informacao
      ? `<p class="posto-efetivo"><b>${p.presentes}</b><span>${p.previsto ? `de ${p.previsto} previstos` : 'guarda-vidas'} ${p.sem_sinal ? 'no último dado recebido' : 'no posto agora'}</span></p>`
      : '';
    return `<article class="posto posto-${p.status}" id="posto-${esc(p.id)}">
      <div class="posto-topo"><h3>${esc(p.nome)}</h3>${selo(p.status)}</div>
      ${efetivo}
      <p class="posto-info"><span>${esc(frasePosto(p))}</span><span>Horário do posto: ${p.hora_inicio} às ${p.hora_fim}</span></p>
      ${extras ? `<p class="posto-info">${extras}</p>` : ''}
      ${nota ? `<p class="posto-nota">${esc(nota)}</p>` : ''}
    </article>`;
  }

  function resumo(d) {
    const pr = d.praia;
    if (!d.postos.length) {
      return `${selo('sem_posto')}
        ${pr.observacao ? `<p><strong>${esc(pr.observacao)}.</strong></p>` : ''}
        <p>Sem guarda-vidas, o risco aumenta. Prefira tomar banho em praias vigiadas, entre as bandeiras vermelha e amarela, e veja as <a href="/seguranca">orientações de segurança</a>.</p>
        <p>Em emergência, ligue <a href="tel:193">193</a>.</p>`;
    }
    const comInfo = d.postos.filter((p) => p.em_horario && !p.sem_sinal && !p.sem_informacao);
    const numero = comInfo.length ? `<p class="posto-efetivo"><b>${pr.no_posto}</b><span>${pr.previstos ? `de ${pr.previstos} previstos para hoje` : 'guarda-vidas nos postos'}</span></p>` : '';
    return `${selo(pr.status)}${numero}
      <p>${pr.postos === 1 ? '1 posto' : `${pr.postos} postos`} nesta praia. ${comInfo.length ? `Situação às ${esc(d.relogio.hhmm)}.` : 'Ainda sem informação de presença dos postos agora.'}</p>
      <p><a class="link" href="#secao-postos">Ver cada posto e o mapa</a></p>`;
  }

  async function carregar() {
    try {
      const d = await api('/api/publico/praias/' + encodeURIComponent(slug));
      document.getElementById('agora').textContent = `Situação às ${d.relogio.hhmm}. Atualiza sozinho a cada minuto.`;
      document.getElementById('resumo-gv').innerHTML = resumo(d);
      if (!d.postos.length) {
        document.getElementById('secao-postos').remove();
        document.getElementById('agora').textContent = 'Nenhum posto de guarda-vidas cadastrado nesta praia.';
        clearInterval(repetir);
        return;
      }
      document.getElementById('postos').innerHTML = d.postos.map(cartao).join('');
      if (!mapa) {
        mapa = criarMapa('mapa', { centro: [d.praia.latitude, d.praia.longitude], zoom: 14 });
        marcadores = marcarPostos(mapa, d.postos, { link: false });
        if (d.postos.length > 1) mapa.fitBounds(L.featureGroup(Object.values(marcadores)).getBounds().pad(0.4), { maxZoom: 15 });
        if (d.balneabilidade?.pontos?.length) window.SIGPO.mapa.marcarPontosAgua(mapa, d.balneabilidade.pontos);
        if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
      } else atualizarMarcadores(marcadores, d.postos);
    } catch (e) { document.getElementById('agora').textContent = e.message; }
  }
  const repetir = setInterval(carregar, 60_000);
  carregar();
})();
