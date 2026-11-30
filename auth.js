const SUPABASE_URL =
  "https://uucmtpaxoxcskiqlnwex.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_ltbSUdDHDz1W1k1NMAQCCg_3qnJgT61";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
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
