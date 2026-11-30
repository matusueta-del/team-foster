const SUPABASE_URL =
  "https://uucmtpaxoxcskiqlnwex.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_ltbSUdDHDz1W1k1NMAQCCg_3qnJgT61";

const inviteFragment = new URLSearchParams(window.location.hash.slice(1));
const hasInviteFragment = inviteFragment.get("type") === "invite";
if (hasInviteFragment) {
  const cleanUrl = new URL(window.location.href);
  cleanUrl.hash = "";
  history.replaceState(null, "", cleanUrl);
}

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  { auth: { detectSessionInUrl: !hasInviteFragment } }
);

window.TeamFosterAuth = {
  async login(email, password) {
    const { data, error } =
      await db.auth.signInWithPassword({
        email: email.trim(),
        password
      });

    if (error) throw error;
    return data;
  },

  async logout() {
    const { error } = await db.auth.signOut();
    if (error) throw error;
  },

  async session() {
    const { data, error } =
      await db.auth.getSession();

    if (error) throw error;
    return data.session;
  },

  async profile() {
    const { data: { user }, error: authError } =
      await db.auth.getUser();

    if (authError) throw authError;
    if (!user) return null;

    const { data, error } = await db
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (error?.code === "PGRST116") {
      await db.auth.signOut({ scope: "local" });
      throw new Error("Perfil sin acceso");
    }
    if (error) throw error;
    if (!data.active) {
      await this.logout();
      throw new Error("Cuenta desactivada");
    }

    return data;
  },

  async paces(athleteId) {
    const { data, error } = await db
      .from("paces")
      .select("*")
      .eq("athlete_id", athleteId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async inviteAthlete(name, email) {
    const { data, error } = await db.functions.invoke("invite-athlete", {
      body: { name, email }
    });
    if (error) {
      const body = await error.context?.json?.().catch(() => null);
      throw new Error(body?.message ?? "No se pudo enviar la invitación. Reintentá.");
    }
    return data;
  },

  async acceptInvite(token) {
    const accessToken = inviteFragment.get("access_token");
    const refreshToken = inviteFragment.get("refresh_token");
    if (!token && (!accessToken || !refreshToken)) {
      throw new Error("El enlace no contiene una sesión válida.");
    }
    const { data, error } = token
      ? await db.auth.verifyOtp({ token_hash: token, type: "invite" })
      : await db.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error || !data.session) throw new Error("El enlace no es válido o ya fue usado.");
    const profile = await this.profile();
    if (!profile || profile.role !== "athlete" || profile.id !== data.user?.id) {
      throw new Error("La invitación no corresponde a un atleta activo.");
    }
    return profile.id;
  },

  async setInvitePassword(athleteId, password) {
    const profile = await this.profile();
    if (profile?.id !== athleteId || profile.role !== "athlete") {
      throw new Error("La sesión cambió. Volvé a iniciar sesión.");
    }
    const { error } = await db.auth.updateUser({ password });
    if (error) throw error;
  },

  async athletes() {
    const athletes = [];
    const batchSize = 100;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await db
        .from("profiles")
        .select("id,full_name,group_number,active,paces(ccs,ccm,ccr)")
        .neq("role", "admin")
        .order("full_name")
        .order("id")
        .range(offset, offset + batchSize - 1);

      if (error) throw error;
      athletes.push(...data);
      if (data.length < batchSize) return athletes;
    }
  },

  async saveAthlete(fields) {
    const { error } = await db.rpc("admin_save_athlete", fields);
    if (error) throw error;
  },

  async payments(athleteId) {
    const { data, error } = await db
      .from("payments")
      .select("*")
      .eq("athlete_id", athleteId)
      .order("period", { ascending: false });

    if (error) throw error;
    return data;
  }
};
