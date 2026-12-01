
import { Router } from "express";

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const MATERIAIS = ["plastico", "papel", "vidro", "metal", "eletronicos", "pilhas"];

function erroSupabase(error) {
  return error?.message || "Não foi possível concluir a operação.";
}

export function criarApi({ supabase, pontos }) {
  const router = Router();
  const { auth, admin } = supabase;

  async function usuarioAutenticado(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ erro: "Faça login para continuar." });
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ erro: "Sessão inválida ou expirada." });
    req.user = data.user;
    next();
  }

  async function perfilDoUsuario(userId) {
    const { data, error } = await admin.from("perfis").select("*").eq("id", userId).maybeSingle();
    if (error) throw error;
    return data;
  }

  router.get("/pontos", (_req, res) => res.json({ pontos }));

  router.post("/auth/cadastro", async (req, res) => {
    try {
      const nome = String(req.body?.nome || "").trim();
      const email = String(req.body?.email || "").trim().toLowerCase();
      const senha = String(req.body?.senha || "");
      if (!nome) return res.status(400).json({ erro: "Informe seu nome." });
      if (!EMAIL_RE.test(email)) return res.status(400).json({ erro: "Informe um e-mail válido." });
      if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter pelo menos 8 caracteres." });

      const { data, error } = await auth.auth.signUp({ email, password: senha, options: { data: { nome } } });
      if (error) return res.status(400).json({ erro: erroSupabase(error) });
      if (!data.user) return res.status(400).json({ erro: "Não foi possível criar a conta." });

      const { error: perfilError } = await admin.from("perfis").upsert({
        id: data.user.id, nome, email, notificacoes: true, localizacao: true
      });
      if (perfilError) return res.status(500).json({ erro: erroSupabase(perfilError) });

      if (!data.session) {
        return res.status(201).json({ mensagem: "Conta criada! Verifique seu e-mail para confirmar o cadastro e depois faça login." });
      }
      res.status(201).json({ token: data.session.access_token, usuario: {
        id: data.user.id, nome, email, notificacoes: true, localizacao: true,
        criadoEm: data.user.created_at
      }});
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  router.post("/auth/login", async (req, res) => {
    try {
      const email = String(req.body?.email || "").trim().toLowerCase();
      const senha = String(req.body?.senha || "");
      if (!EMAIL_RE.test(email) || !senha) return res.status(400).json({ erro: "Informe e-mail e senha." });
      const { data, error } = await auth.auth.signInWithPassword({ email, password: senha });
      if (error || !data.session) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
      const { data: perfil, error: perfilError } = await admin.from("perfis").select("*").eq("id", data.user.id).maybeSingle();
      if (perfilError) return res.status(500).json({ erro: erroSupabase(perfilError) });
      const usuario = perfil || { id: data.user.id, nome: data.user.user_metadata?.nome || "", email };
      res.json({ token: data.session.access_token, usuario: { ...usuario, criadoEm: data.user.created_at } });
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  router.get("/perfil", usuarioAutenticado, async (req, res) => {
    try {
      const perfil = await perfilDoUsuario(req.user.id);
      if (!perfil) return res.status(404).json({ erro: "Perfil não encontrado." });
      res.json({ usuario: { ...perfil, criadoEm: req.user.created_at } });
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  router.put("/perfil", usuarioAutenticado, async (req, res) => {
    try {
      const atualizacao = {};
      if (req.body?.nome !== undefined) {
        const nome = String(req.body.nome).trim();
        if (!nome) return res.status(400).json({ erro: "O nome não pode ficar vazio." });
        atualizacao.nome = nome;
      }
      if (req.body?.email !== undefined) {
        const email = String(req.body.email).trim().toLowerCase();
        if (!EMAIL_RE.test(email)) return res.status(400).json({ erro: "Informe um e-mail válido." });
        const { error } = await auth.auth.admin.updateUserById(req.user.id, { email });
        if (error) return res.status(400).json({ erro: erroSupabase(error) });
        atualizacao.email = email;
      }
      for (const campo of ["notificacoes", "localizacao"]) {
        if (req.body?.[campo] !== undefined) {
          if (typeof req.body[campo] !== "boolean") return res.status(400).json({ erro: `Valor inválido para ${campo}.` });
          atualizacao[campo] = req.body[campo];
        }
      }
      if (!Object.keys(atualizacao).length) return res.status(400).json({ erro: "Nenhum dado válido enviado." });
      const { data, error } = await admin.from("perfis").update(atualizacao).eq("id", req.user.id).select("*").single();
      if (error) return res.status(400).json({ erro: erroSupabase(error) });
      res.json({ usuario: data });
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  router.get("/historico", usuarioAutenticado, async (req, res) => {
    try {
      const { data, error } = await admin.from("historico_descartes").select("*")
        .eq("usuario_id", req.user.id).order("criado_em", { ascending: false });
      if (error) throw error;
      res.json({ historico: (data || []).map(h => ({
        id: h.id, pontoId: h.ponto_id, materiais: h.materiais,
        pesoKg: h.peso_kg, criadoEm: h.criado_em
      })) });
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  router.post("/historico", usuarioAutenticado, async (req, res) => {
    try {
      const pontoId = String(req.body?.pontoId || "");
      const materiais = req.body?.materiais;
      const pesoKg = req.body?.pesoKg == null ? null : Number(req.body.pesoKg);
      const ponto = pontos.find(p => p.id === pontoId);
      if (!ponto) return res.status(400).json({ erro: "Ponto de coleta inválido." });
      if (!Array.isArray(materiais) || !materiais.length || materiais.some(m => !MATERIAIS.includes(m) || !ponto.materiais.includes(m))) {
        return res.status(400).json({ erro: "Selecione materiais aceitos pelo ponto escolhido." });
      }
      if (pesoKg !== null && (!Number.isFinite(pesoKg) || pesoKg < 0 || pesoKg > 500)) {
        return res.status(400).json({ erro: "O peso deve estar entre 0 e 500 kg." });
      }
      const { data, error } = await admin.from("historico_descartes").insert({
        usuario_id: req.user.id, ponto_id: pontoId, materiais, peso_kg: pesoKg
      }).select("*").single();
      if (error) throw error;
      res.status(201).json({ descarte: {
        id: data.id, pontoId: data.ponto_id, materiais: data.materiais,
        pesoKg: data.peso_kg, criadoEm: data.criado_em
      }});
    } catch (e) { res.status(500).json({ erro: erroSupabase(e) }); }
  });

  return router;
}
