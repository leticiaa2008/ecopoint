// Tela de entrada: login e cadastro pelo backend (POST /api/auth/login e /api/auth/cadastro)
import "./base.js";
import { supabaseOAuth, supabaseOAuthConfigurado } from "./supabase.js";
(async function () {
  const EP = window.EP;

  // Páginas internas permitidas como destino depois do login
  const destino = () => {
    const v = EP.param("voltar");
    return v && /^[a-z]+\.html$/i.test(v) ? v : "perfil.html";
  };
  const el = (id) => document.getElementById(id);
  const formulario = el("form-login");
  const mensagem = el("mensagem");
  const botao = el("botao-enviar");
  let modo = EP.param("modo") === "cadastrar" ? "cadastrar" : "entrar";
  let enviando = false;

  // Recupera a sessão devolvida pelo Google antes de verificar se já existe login.
  if (supabaseOAuthConfigurado && supabaseOAuth) {
    const { data: { session } } = await supabaseOAuth.auth.getSession();
    if (session?.access_token) {
      const usuario = session.user;
      EP.sessao.entrar(session.access_token, {
        id: usuario.id,
        nome: usuario.user_metadata?.full_name || usuario.user_metadata?.name || usuario.email?.split("@")[0] || "",
        email: usuario.email || "",
        avatar: usuario.user_metadata?.avatar_url || ""
      });
      window.location.replace(destino());
      return;
    }
  }
  if (EP.sessao.logado()) { window.location.replace(destino()); return; }

  function aviso(texto, tipo) {
    mensagem.textContent = texto || "";
    mensagem.classList.toggle("hidden", !texto);
    mensagem.classList.toggle("bg-red-50", tipo !== "ok");
    mensagem.classList.toggle("text-red-700", tipo !== "ok");
    mensagem.classList.toggle("bg-eco-suave", tipo === "ok");
    mensagem.classList.toggle("text-eco-escuro", tipo === "ok");
  }

  function desenhar() {
    const cadastro = modo === "cadastrar";
    el("campo-nome-rotulo").classList.toggle("hidden", !cadastro);
    el("nome").required = cadastro;
    el("senha").autocomplete = cadastro ? "new-password" : "current-password";
    el("dica-senha").textContent = cadastro ? "Use pelo menos 8 caracteres." : "";
    el("subtitulo").textContent = cadastro
      ? "Crie uma conta para guardar seus dados e seu histórico de descartes."
      : "Entre para ver seu perfil e seu histórico de descartes.";
    botao.textContent = enviando ? "Aguarde..." : cadastro ? "Criar conta" : "Entrar";
    [["aba-entrar", !cadastro], ["aba-cadastrar", cadastro]].forEach(([id, ativo]) => {
      const aba = el(id);
      aba.setAttribute("aria-selected", ativo);
      aba.classList.toggle("bg-white", ativo);
      aba.classList.toggle("shadow-cartao", ativo);
      aba.classList.toggle("text-eco-escuro", ativo);
      aba.classList.toggle("text-tinta/60", !ativo);
    });
    botao.disabled = enviando || !EP.apiConfigurada;
  }

  const botaoGoogle = el("botao-google");
  botaoGoogle.addEventListener("click", async () => {
    if (!supabaseOAuthConfigurado || !supabaseOAuth) {
      return aviso("Configure SUPABASE_URL e SUPABASE_ANON_KEY no arquivo src/js/supabase.js primeiro.");
    }
    botaoGoogle.disabled = true;
    botaoGoogle.textContent = "Conectando ao Google...";
    const { error } = await supabaseOAuth.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname + "?voltar=" + encodeURIComponent(destino()) }
    });
    if (error) {
      aviso("Não foi possível entrar com Google: " + error.message);
      botaoGoogle.disabled = false;
      botaoGoogle.textContent = "Continuar com Google";
    }
  });

  el("aba-entrar").addEventListener("click", () => { modo = "entrar"; aviso(""); desenhar(); });
  el("aba-cadastrar").addEventListener("click", () => { modo = "cadastrar"; aviso(""); desenhar(); });
  el("aviso-api").classList.toggle("hidden", EP.apiConfigurada);

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (enviando || !EP.apiConfigurada) return;
    const cadastro = modo === "cadastrar";
    const nome = el("nome").value.trim();
    const email = el("email").value.trim();
    const senha = el("senha").value;

    if (cadastro && !nome) return aviso("Digite seu nome.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return aviso("Digite um e-mail válido.");
    if (!senha) return aviso("Digite sua senha.");
    if (cadastro && senha.length < 8) return aviso("A senha precisa ter pelo menos 8 caracteres.");

    enviando = true;
    aviso("");
    desenhar();
    try {
      const resposta = await EP.api.post(cadastro ? "/api/auth/cadastro" : "/api/auth/login",
        cadastro ? { nome, email, senha } : { email, senha }, { publica: true });
      if (resposta && resposta.token) {
        EP.sessao.entrar(resposta.token, resposta.usuario || { nome, email });
        window.location.href = destino();
        return;
      }
      // Cadastro que exige confirmar o e-mail antes de entrar
      if (cadastro && resposta && resposta.mensagem) {
        modo = "entrar";
        el("senha").value = "";
        aviso(resposta.mensagem, "ok");
      } else {
        aviso("Resposta inesperada do servidor.");
      }
    } catch (e) {
      aviso(EP.api.mensagem(e));
    } finally {
      enviando = false;
      desenhar();
    }
  });

  desenhar();
})();
