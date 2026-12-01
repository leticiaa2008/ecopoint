// Configuração pública do Supabase usada somente para OAuth Google no navegador.
// Preencha com Project URL e anon/public key do seu projeto.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const SUPABASE_URL = "https://SEU-PROJETO.supabase.co";
export const SUPABASE_ANON_KEY = "SUA_CHAVE_ANON_PUBLIC";
export const supabaseOAuthConfigurado =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("SEU-PROJETO") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("SUA_CHAVE");

export const supabaseOAuth = supabaseOAuthConfigurado
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;
