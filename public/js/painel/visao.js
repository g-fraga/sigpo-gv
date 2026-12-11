// Visão geral (administração e supervisão).
// Pensada para ser lida de cima para baixo: primeiro o resumo em uma frase, depois o que precisa
// de atenção e, por fim, a situação de cada posto.
P.iniciar(async () => {
  const { api, esc, selo, seloDe } = P;
  const op = await P.opcoes();
  const STATUS = window.SIGPO.STATUS;

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Região<select name="regiao"><option value="">Toda a cidade</option>${op.regioes.map((r) => `<option value="${r.id}">${esc(r.nome)}</option>`).join('')}</select></label>
      <label>Praia<select name="praia"><option value="">Todas as praias</option>${op.praias.map((p) => `<option value="${p.slug}" data-regiao="${p.regiao_id}">${esc(p.nome)}</option>`).join('')}</select></label>
      <label class="filtro-check"><input type="checkbox" name="problemas"> Mostrar só postos com algo a resolver</label>
    </form>

    <div id="resumo">${P.estado('carregando', 'Carregando a situação dos postos...')}</div>

    <div class="grade-visao">
      <section class="bloco" aria-labelledby="t-postos">
        <div class="bloco-topo">
          <h2 id="t-postos">Situação dos postos</h2>
          <ul class="legenda-situacao" aria-label="Legenda">
            <li><i class="cor-ok"></i>Equipe completa</li><li><i class="cor-atencao"></i>Falta gente</li><li><i class="cor-neutro"></i>Sem informação</li>
          </ul>
        </div>
        <p class="bloco-nota">Toque em um posto para ver quem está escalado e se já chegou. Só aparecem nomes de quem está na escala de hoje ou registrou presença.</p>
        <div id="lista-postos"></div>
      </section>
      <div class="coluna-visao">
        <section class="bloco" aria-labelledby="t-atencao">
          <h2 id="t-atencao">Precisa de atenção</h2>
          <div id="atencao"></div>
        </section>
        <section class="bloco" aria-labelledby="t-mapa">
          <h2 id="t-mapa">Mapa</h2>
          <div class="mapa mapa-painel" id="mapa" role="region" aria-label="Mapa dos postos"></div>
        </section>
      </div>
    </div>`;

  const $ = (id) => document.getElementById(id);
  let mapa = null; let marcadores = null; let filtroDoMapa = null; let ultimo = null;
  const filtros = P.filtros($('filtros'), () => (ultimo && document.activeElement?.name === 'problemas' ? desenhar(ultimo) : carregar()));

  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const temProblema = (p) => p.em_horario && (p.pendentes > 0 || p.sem_sinal || ['reduzido', 'sem_efetivo'].includes(p.status));

  // Frase que resume tudo, escrita para qualquer pessoa entender.
  function resumo(d) {
    const k = d.resumo;
    const comProblema = d.postos.filter(temProblema).length;
    const comInfo = d.postos.filter((p) => p.em_horario && !p.sem_informacao && !p.sem_sinal);
    const completos = comInfo.filter((p) => p.status === 'completo').length;
    const card = (valor, rotulo, nota, link, tom = '') => `<${link ? `a href="${link}"` : 'div'} class="cartao-numero ${tom}">
        <strong>${valor}</strong><span>${esc(rotulo)}</span>${nota ? `<small>${nota}</small>` : ''}</${link ? 'a' : 'div'}>`;
    const frase = k.escalados
      ? `<b>${k.presentes}</b> guarda-vidas confirmados nos postos, com <b>${k.escalados}</b> escalados para hoje. ${k.pendentes ? plural(k.pendentes, 'pessoa ainda não confirmou', 'pessoas ainda não confirmaram') + ' presença.' : 'Todos os escalados até agora já confirmaram.'}`
      : `<b>${k.presentes}</b> guarda-vidas confirmados nos postos. Ainda não há escala para hoje na planilha.`;
    return `
      <section class="resumo-dia">
        <p class="resumo-hora">Às ${d.relogio.hhmm}. Atualiza sozinho a cada minuto.</p>
        <p class="resumo-frase">${frase}</p>
      </section>
      <div class="cartoes-numero">
        ${card(`${completos}<em>/${comInfo.length}</em>`, 'postos com equipe completa', comInfo.length ? (comProblema ? plural(comProblema, 'posto precisa', 'postos precisam') + ' de atenção' : 'tudo certo') : 'nenhum posto com informação agora')}
        ${card(`${k.presentes}${k.previstos ? `<em>/${k.previstos}</em>` : ''}`, 'guarda-vidas no posto', k.previstos ? 'em relação ao previsto' : '')}
        ${card(k.pendentes, 'não confirmaram presença', k.pendentes ? 'Ver quem' : '', k.pendentes ? '/painel/alertas' : '', k.pendentes ? 'tom-perigo' : '')}
        ${card(k.sem_atualizacao, 'postos sem informação', k.sem_atualizacao ? 'sem terminal ligado e sem registro hoje' : '', '', k.sem_atualizacao ? 'tom-atencao' : '')}
      </div>`;
  }

  function atencao(d) {
    if (!d.alertas.length) return P.estado('vazio', 'Nada pendente agora.');
    const itens = d.alertas.slice(0, 5).map((a) => `<li class="aviso-item aviso-${a.tom === 'perigo' ? 'perigo' : 'atencao'}">
        <p class="aviso-titulo">${esc(a.titulo)}</p>
        <p class="aviso-detalhe">${esc(a.detalhe || '')}</p>
      </li>`).join('');
    return `<ul class="lista-avisos">${itens}</ul><a class="botao botao-secundario botao-bloco" href="/painel/alertas">${d.alertas.length > 5 ? `Ver todos os ${d.alertas.length} alertas` : 'Abrir alertas'}</a>`;
  }

  function pessoas(p) {
    if (!p.pessoas.length) return P.estado('vazio', p.previsto ? 'Previsto sem nomes na escala de hoje.' : 'Ninguém escalado neste posto hoje.');
    return `<ul class="lista-pessoas">${p.pessoas.map((pe) => `<li>
      <span class="pessoa-nome">${esc(pe.nome)} <small>${esc(pe.usuario)}${pe.escalado ? '' : ', fora da escala'}</small></span>
      <span>${seloDe('situacaoPessoa', pe.chave)}${pe.desde && !['aguardando', 'pendentes'].includes(pe.chave) ? ` <small>desde ${pe.desde}</small>` : ''}</span></li>`).join('')}</ul>`;
  }

  function observacao(p) {
    if (p.sem_sinal) return `Terminal sem sinal desde ${p.atualizado}`;
    if (p.sem_informacao) return 'Sem terminal ligado e sem registro hoje';
    const partes = [];
    if (p.pendentes) partes.push(plural(p.pendentes, 'não confirmou', 'não confirmaram'));
    if (p.transito) partes.push(plural(p.transito, 'em outro posto', 'em outro posto'));
    if (p.terminal) partes.push(p.online ? 'terminal ligado' : '');
    return partes.filter(Boolean).join(', ');
  }

  function listaPostos(d) {
    const soProblemas = filtros().problemas;
    const lista = soProblemas ? d.postos.filter(temProblema) : d.postos;
    if (!lista.length) return P.estado('vazio', soProblemas ? 'Nenhum posto com problema agora.' : 'Nenhum posto com esses filtros.');
    const grupos = new Map();
    for (const p of lista) { if (!grupos.has(p.praia)) grupos.set(p.praia, []); grupos.get(p.praia).push(p); }
    return [...grupos].map(([praia, ps]) => `<div class="grupo-praia">
      <h3>${esc(praia)}</h3>
      ${ps.map((p) => `<details class="linha-posto" data-id="${esc(p.id)}">
        <summary>
          <span class="linha-posto-nome">${esc(p.nome)} <small>nº ${esc(String(p.numero ?? ''))}${p.tipo === 'avancado' ? ', avançado' : ''}</small></span>
          <span class="linha-posto-equipe"><b>${p.presentes}</b>${p.previsto ? ` de ${p.previsto}` : ''}</span>
          <span class="linha-posto-situacao">${selo(STATUS[p.status], P.tom(p.status))}</span>
          <span class="linha-posto-obs${p.pendentes || p.sem_sinal ? '' : ' neutra'}">${esc(observacao(p))}</span>
        </summary>
        ${pessoas(p)}
      </details>`).join('')}
    </div>`).join('');
  }

  function desenhar(d) {
    ultimo = d;
    $('resumo').innerHTML = resumo(d);
    const abertos = new Set([...document.querySelectorAll('.linha-posto[open]')].map((el) => el.dataset.id));
    $('lista-postos').innerHTML = listaPostos(d);
    for (const el of document.querySelectorAll('.linha-posto')) if (abertos.has(el.dataset.id)) el.open = true;
    $('atencao').innerHTML = atencao(d);

    // Mapa: na atualização automática só troca os marcadores; ao mudar o filtro, refaz o enquadramento.
    const chave = JSON.stringify({ regiao: filtros().regiao, praia: filtros().praia });
    if (!mapa) mapa = window.SIGPO.mapa.criarMapa($('mapa'));
    if (chave !== filtroDoMapa) {
      if (marcadores) Object.values(marcadores).forEach((m) => m.remove());
      marcadores = window.SIGPO.mapa.marcarPostos(mapa, d.postos, { link: false });
      if (d.postos.length) mapa.fitBounds(L.featureGroup(Object.values(marcadores)).getBounds(), { padding: [24, 24], maxZoom: 15 });
      filtroDoMapa = chave;
    } else window.SIGPO.mapa.atualizarMarcadores(marcadores, d.postos);
  }

  // Ao trocar a região, a lista de praias mostra só as daquela região.
  const selPraia = document.querySelector('[name=praia]');
  const selRegiao = document.querySelector('[name=regiao]');
  selRegiao.addEventListener('change', () => {
    for (const o of selPraia.options) o.hidden = !!(selRegiao.value && o.dataset.regiao && o.dataset.regiao !== selRegiao.value);
    if (selPraia.selectedOptions[0]?.hidden) selPraia.value = '';
  });

  async function carregar() {
    try { desenhar(await api('/api/painel/visao' + P.qs({ regiao: filtros().regiao, praia: filtros().praia }))); }
    catch (e) { $('resumo').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
  setInterval(carregar, 60_000);
});
