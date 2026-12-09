// Formulário de login (usuário e senha da aba "usuarios" da planilha).
(() => {
  const { api } = window.SIGPO;
  const form = document.getElementById('form-entrar');
  const erro = document.getElementById('erro');

  // Contas de teste (só aparecem quando o site está sem a planilha, com dados fictícios).
  document.querySelectorAll('[data-usuario]').forEach((b) => b.addEventListener('click', () => {
    form.usuario.value = b.dataset.usuario;
    form.senha.value = b.dataset.senha;
    form.querySelector('button[type=submit]').focus();
  }));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erro.textContent = '';
    if (!form.usuario.value.trim() || !form.senha.value) { erro.textContent = 'Informe usuário e senha.'; return; }
    const botao = form.querySelector('button[type=submit]');
    botao.disabled = true; botao.textContent = 'Entrando...';
    try {
      await api('/api/auth/entrar', { method: 'POST', body: { usuario: form.usuario.value.trim(), senha: form.senha.value } });
      location.href = '/painel';
    } catch (e) {
      erro.textContent = e.message;
      botao.disabled = false; botao.textContent = 'Entrar';
    }
  });
})();
