// Guarda-vidas: pedir revisão de um registro (ou de um registro que não apareceu) e acompanhar a resposta.
P.iniciar(async (u) => {
  const { api, esc, seloDe, nome } = P;
  const hoje = u.relogio.data;
  const [rev, regs] = await Promise.all([api('/api/gv/revisoes'), api('/api/gv/registros' + P.qs({ de: P.somaDias(hoje, -30), ate: hoje }))]);
  const validos = regs.registros.filter((r) => r.situacao === 'valido' && !r.em_revisao);

  P.app.innerHTML = `
    <div class="grade-painel">
      <section class="bloco"><h2>Novo pedido</h2>
        <form id="form-pedido" class="campos" novalidate>
          <label class="inteiro">Motivo<select name="motivo">${Object.entries(rev.motivos).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label class="inteiro" data-campo="registro">Registro<select name="registro_id"><option value="">Escolha o registro</option>${validos.map((r) => `<option value="${esc(r.id)}">${P.data(r.data)} ${r.hora}, ${esc(nome('tipo', r.tipo))}, ${esc(r.posto)}</option>`).join('')}</select></label>
          <label data-campo="data" hidden>Dia<input type="date" name="data" max="${hoje}" min="${P.somaDias(hoje, -30)}"></label>
          <label>Horário correto<input type="time" name="hora"></label>
          <label class="inteiro">Explique o que aconteceu<textarea name="justificativa" minlength="15" required placeholder="Ex.: digitei a senha às 07:58, mas o terminal demorou a responder"></textarea></label>
          <p class="janela-erro inteiro" id="erro" role="alert"></p>
          <button class="botao" type="submit">Enviar pedido</button>
        </form>
      </section>
      <section class="bloco"><h2>Meus pedidos <small>${rev.pedidos.length}</small></h2><div id="pedidos"></div></section>
    </div>`;

  const form = document.getElementById('form-pedido');
  const ajustar = () => {
    const ausente = form.motivo.value === 'ausente';
    form.querySelector('[data-campo=registro]').hidden = ausente;
    form.querySelector('[data-campo=data]').hidden = !ausente;
  };
  form.motivo.addEventListener('change', ajustar); ajustar();

  function desenharPedidos(pedidos) {
    document.getElementById('pedidos').innerHTML = pedidos.length ? `<ul class="lista-simples">${pedidos.map((p) => `<li><span>${seloDe('revisao', p.situacao)}</span>
      <span><strong>${esc(p.id)}: ${esc(p.motivo_texto)}</strong>
      <small>${p.registro ? `${esc(nome('tipo', p.registro.tipo))} de ${P.data(p.registro.data)} às ${p.registro.hora}` : `Dia ${P.data(p.data)}`}${p.hora_informada ? `, horário informado ${p.hora_informada}` : ''}. ${esc(p.posto)}</small>
      ${p.resposta ? `<small>Resposta de ${esc(p.respondido_por || 'supervisão')}: ${esc(p.resposta)}</small>` : ''}</span></li>`).join('')}</ul>` : P.estado('vazio', 'Você ainda não fez pedidos.');
  }
  desenharPedidos(rev.pedidos);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const erro = document.getElementById('erro'); erro.textContent = '';
    const v = P.valores(form);
    try {
      const r = await api('/api/gv/revisoes', { method: 'POST', body: v });
      P.mensagem('sucesso', r.mensagem);
      form.reset(); ajustar();
      desenharPedidos((await api('/api/gv/revisoes')).pedidos);
    } catch (e) { erro.textContent = e.message; }
  });
});
