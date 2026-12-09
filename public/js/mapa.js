// Mapa com Leaflet + OpenStreetMap. Cada posto vira um marcador com o número de guarda-vidas no posto.
// Os pontos de coleta do IMA podem aparecer como uma camada extra (círculos com a situação da água).
(() => {
  const { esc, selo, frasePosto, textoEfetivo, seloAgua, classeAgua, dataBr } = window.SIGPO;

  function criarMapa(elemento, { centro = [-27.61, -48.47], zoom = 11 } = {}) {
    const mapa = L.map(elemento, { scrollWheelZoom: false, zoomSnap: 0.25 }).setView(centro, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa);
    // A roda do mouse só dá zoom depois de clicar no mapa, para não "prender" a rolagem da página.
    mapa.on('click', () => mapa.scrollWheelZoom.enable());
    mapa.on('mouseout', () => mapa.scrollWheelZoom.disable());
    return mapa;
  }

  function icone(p) {
    const numero = p.em_horario && !p.sem_informacao ? p.presentes : '–';
    return L.divIcon({
      className: '',
      html: `<span class="pino pino-${p.status}"><b>${numero}</b></span>`,
      iconSize: [34, 34],
      iconAnchor: [17, 41], // a ponta do marcador (girado 45°) fica exatamente sobre a coordenada
      popupAnchor: [0, -36],
    });
  }

  function conteudoPopup(p, link) {
    const efetivo = p.em_horario && !p.sem_informacao ? `<p><b>${p.presentes}</b>${p.previsto ? ` de ${p.previsto}` : ''} guarda-vidas no posto</p>` : '';
    return `
        <strong>${esc(p.praia)}</strong>
        <p>${esc(p.nome)}${p.tipo === 'avancado' ? ' (posto avançado)' : ''}</p>
        <p>${selo(p.status)}</p>
        ${efetivo}
        <p>${esc(frasePosto(p))}</p>
        ${p.sazonal ? '<p>Funciona só na alta temporada.</p>' : ''}
        ${p.precisao !== 'conferida' ? '<p class="nota-mapa">Posição aproximada no mapa.</p>' : ''}
        ${link ? `<a class="botao-popup" href="/praias/${encodeURIComponent(p.slug)}#posto-${encodeURIComponent(p.id)}">Ver a praia</a>` : ''}`;
  }

  const textoDoPosto = (p) => `${p.praia}, ${p.nome}: ${p.em_horario ? `${textoEfetivo(p)} guarda-vidas` : 'fora do horário'}`;

  function marcarPostos(mapa, postos, { link = true } = {}) {
    const marcadores = {};
    for (const p of postos) {
      const texto = textoDoPosto(p);
      const m = L.marker([p.latitude, p.longitude], { icon: icone(p), title: texto, alt: texto, keyboard: true }).addTo(mapa);
      m.bindPopup(conteudoPopup(p, link));
      m.link = link;
      marcadores[p.id] = m;
    }
    return marcadores;
  }

  function atualizarMarcadores(marcadores, postos) {
    for (const p of postos) {
      const m = marcadores[p.id];
      if (!m) continue;
      m.setIcon(icone(p));
      m.setPopupContent(conteudoPopup(p, m.link));
    }
  }

  // Camada da balneabilidade: um círculo por ponto de coleta do IMA.
  const COR_AGUA = { propria: '#1D7A4C', impropria: '#D7262E', suspensa: '#5E6B79' };
  function marcarPontosAgua(mapa, pontos, { adicionar = true } = {}) {
    const camada = L.layerGroup();
    for (const p of pontos) {
      if (p.latitude == null || p.longitude == null) continue;
      const c = classeAgua(p.condicao);
      const texto = `${p.balneario}, ${p.ponto}: ${window.SIGPO.AGUA[p.condicao] || 'sem classificação'}`;
      L.circleMarker([p.latitude, p.longitude], { radius: 7, weight: 2, color: '#FFFFFF', fillColor: COR_AGUA[c], fillOpacity: 1 })
        .bindTooltip(esc(texto))
        .bindPopup(`<strong>${esc(p.balneario)}</strong><p>${esc(p.ponto)}${p.localizacao ? `: ${esc(p.localizacao)}` : ''}</p><p>${seloAgua(p.condicao)}</p>
          <p>${p.ultima_coleta ? `Coleta de ${dataBr(p.ultima_coleta)}` : 'Data da coleta não informada'}</p><p class="nota-mapa">Fonte: IMA</p>`)
        .addTo(camada);
    }
    if (adicionar) camada.addTo(mapa);
    return camada;
  }

  window.SIGPO.mapa = { criarMapa, marcarPostos, atualizarMarcadores, marcarPontosAgua };
})();
