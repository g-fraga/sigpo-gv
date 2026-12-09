// Pedidos de revisão (administração e supervisão): ver e responder.
// Aceitar grava a correção na planilha; recusar só registra a resposta. O guarda-vidas vê as duas.
P.iniciar(async () => {
  const { api, esc, seloDe, nome } = P;
  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Situação<select name="situacao"><option value="aberto">Aguardando análise</option><option value="aceito">Aceitos</option><option value="recusado">Recusados</option><option value="">Todos</option></select></label>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando pedidos...')}</div>`;
  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());
  let dados = null;

  function cartao(p) {
    const r = p.registro_info;
    return `<section class="bloco pedido">
      <h2>Pedido ${esc(p.id)} <small>${seloDe('revisao', p.situacao)}</small></h2>
      <dl class="detalhe-lista">
        <dt>Guarda-vidas</dt><dd>${esc(p.nome)} (${esc(p.usuario)})</dd>
        <dt>Motivo</dt><dd>${esc(p.motivo_texto)}</dd>
        <dt>Registro</dt><dd>${r ? `${esc(nome('tipo', r.tipo))} às ${r.hora} de ${P.data(r.data)}` : `Registro ausente em ${P.data(p.data)}`}${p.hora_informada ? `. Horário informado: <strong>${p.hora_informada}</strong>` : ''}</dd>
        <dt>Posto</dt><dd>${esc(p.posto_nome)}</dd>
        <dt>Explicação</dt><dd>${esc(p.texto)}</dd>
        <dt>Enviado em</dt><dd>${esc(String(p.criado_em).slice(0, 16))}</dd>
        ${p.situacao !== 'aberto' ? `<dt>Resposta</dt><dd>${esc(p.resposta)}<br><small>${esc(p.respondido_por_nome || '')}, ${esc(String(p.respondido_em).slice(0, 16))}</small></dd>` : ''}
      </dl>
      ${p.situacao === 'aberto' ? `<button class="botao" data-responder="${esc(p.id)}">Responder</button>` : ''}
    </section>`;
  }

  P.app.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-responder]'); if (!b) return;
    const p = dados.pedidos.find((x) => x.id === b.dataset.responder);
    const ausente = p.motivo === 'ausente' || !p.registro_info;
    P.dialogo({
      titulo: `Responder pedido ${p.id}`, botao: 'Enviar resposta',
      corpo: `<p>${esc(p.nome)}: ${esc(p.motivo_texto)}. "${esc(p.texto)}"</p>
        <div class="campos">
          <label class="inteiro">Decisão<select name="decisao"><option value="aceito">Aceitar e corrigir</option><option value="recusado">Recusar</option></select></label>
          ${p.motivo === 'nao_reconhece' ? '<p class="inteiro bloco-nota">Aceitar anula o registro (a linha original continua na planilha).</p>' : `
          <label>Horário${ausente ? ' do registro' : ' correto'}<input type="time" name="hora" value="${p.hora_informada || p.registro_info?.hora || ''}"></label>
          <label>Tipo<select name="tipo"><option value="">${ausente ? 'Entrada' : 'Manter'}</option><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>`}
          <label class="inteiro">Resposta ao guarda-vidas<textarea name="resposta" required minlength="10"></textarea></label>
        </div>`,
      aoEnviar: async (v) => { const r = await api(`/api/painel/revisoes/${encodeURIComponent(p.id)}/resposta`, { method: 'POST', body: v }); await carregar(); return r.mensagem; },
    });
  });

  async function carregar() {
    const caixa = document.getElementById('lista');
    try {
      dados = await api('/api/painel/revisoes' + P.qs(filtros()));
      caixa.innerHTML = dados.pedidos.length ? dados.pedidos.map(cartao).join('') : P.estado('vazio', 'Nenhum pedido nesta situação.');
    } catch (e) { caixa.innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
