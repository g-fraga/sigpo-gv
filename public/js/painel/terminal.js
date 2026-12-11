// Terminais de presença (ESP32 + teclado + LCD): quais estão ligados e o que mandaram por último.
// O terminal conversa direto com o site (rota /api/terminal/registrar), com a chave TERMINAL_CHAVE.
P.iniciar(async () => {
  const { api, esc, tabela, selo, nome } = P;

  async function carregar() {
    try {
      const d = await api('/api/painel/terminais');
      P.app.innerHTML = `
        ${d.chave_configurada ? '' : '<p class="aviso aviso-atencao">A variável TERMINAL_CHAVE não está configurada no servidor: os terminais não conseguem registrar presença. Veja docs/configuracao.md.</p>'}
        <section class="bloco"><h2>Terminais <small>${d.terminais.length}</small></h2>
          <p class="bloco-nota">Um terminal aparece aqui depois do primeiro aviso de "ligado" (a cada 5 minutos) ou do primeiro registro. Sem contato há mais de 15 minutos, ele conta como sem sinal; os registros feitos sem internet chegam quando o sinal volta.</p>
          ${tabela([
            { titulo: 'Posto', html: (t) => `<strong>${esc(t.posto)}</strong>${t.numero ? ` <small>nº ${t.numero}</small>` : ''}` },
            { titulo: 'Situação', html: (t) => selo(t.online ? 'Ligado' : 'Sem sinal', t.online ? 'ok' : 'atencao') },
            { titulo: 'Último contato', html: (t) => esc(`${P.data(t.ultimo_contato.slice(0, 10))} ${t.ultimo_contato.slice(11, 16)}`) },
            { titulo: 'Registros hoje', classe: 'num', html: (t) => t.registros_hoje },
            { titulo: 'Versão', html: (t) => esc(t.versao || '–') },
          ], d.terminais, 'Nenhum terminal mandou sinal ainda.')}
        </section>
        <section class="bloco"><h2>Últimos registros dos terminais</h2>
          ${tabela([
            { titulo: 'Quando', html: (r) => `${P.data(r.data)} <strong>${r.hora}</strong>` },
            { titulo: 'Pessoa', html: (r) => `<strong>${esc(r.usuario)}</strong> ${esc(r.nome)}` },
            { titulo: 'Tipo', html: (r) => esc(nome('tipo', r.tipo)) },
            { titulo: 'Posto', html: (r) => esc(r.posto) },
          ], d.ultimos, 'Nenhum registro de terminal ainda.')}
        </section>`;
    } catch (e) { P.app.innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
  setInterval(carregar, 60_000);
});
