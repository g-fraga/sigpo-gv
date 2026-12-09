// Guarda-vidas: os dias em que está escalado (duas semanas para trás e um mês para frente).
P.iniciar(async () => {
  const { api, esc, tabela } = P;
  const d = await api('/api/gv/escala');
  const proximos = d.dias.filter((x) => x.data >= d.hoje);
  const passados = d.dias.filter((x) => x.data < d.hoje).reverse();
  const colunas = [
    { titulo: 'Dia', html: (x) => `${P.diaSemana(x.data)}, <strong>${P.data(x.data)}</strong>${x.data === d.hoje ? ' <small>hoje</small>' : ''}` },
    { titulo: 'Posto', html: (x) => `${esc(x.praia)}, ${esc(x.posto)}` },
    { titulo: 'Região', html: (x) => esc(x.regiao) },
    { titulo: 'Horário do posto', html: (x) => `${x.hora_inicio} às ${x.hora_fim}` },
  ];
  P.app.innerHTML = `
    <section class="bloco"><h2>Próximos dias <small>${proximos.length}</small></h2>${tabela(colunas, proximos, 'Nenhuma escala sua nos próximos 30 dias.')}</section>
    <section class="bloco"><h2>Últimos 14 dias <small>${passados.length}</small></h2>${tabela(colunas, passados, 'Nenhuma escala sua nos últimos 14 dias.')}</section>`;
});
