// Tela de primeiro acesso: cria o primeiro administrador.
(() => {
  const { api } = window.SIGPO;
  const form = document.getElementById('form-primeiro');
  const erro = document.getElementById('erro');
  const estado = document.getElementById('estado');

  api('/api/primeiro-acesso').then((r) => {
    if (!r.disponivel) {
      estado.textContent = 'O primeiro acesso não está disponível: já existe administrador ou o código não foi ligado no servidor.';
      form.querySelector('button[type=submit]').disabled = true;
    }
  }).catch((e) => { estado.textContent = e.message; });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erro.textContent = '';
    const botao = form.querySelector('button[type=submit]');
    botao.disabled = true;
    try {
      const corpo = Object.fromEntries(['codigo', 'nome', 'usuario', 'senha', 'confirmacao'].map((c) => [c, form[c].value]));
      const r = await api('/api/primeiro-acesso', { method: 'POST', body: corpo });
      form.reset();
      estado.textContent = r.mensagem;
    } catch (e) {
      erro.textContent = e.message;
      botao.disabled = false;
    }
  });
})();
