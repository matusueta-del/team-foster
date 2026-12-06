const SUPABASE_URL =
  "https://uucmtpaxoxcskiqlnwex.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_ltbSUdDHDz1W1k1NMAQCCg_3qnJgT61";

const inviteFragment = new URLSearchParams(window.location.hash.slice(1));
const hasInviteFragment = inviteFragment.get("type") === "invite";
const recoveryToken = inviteFragment.get("recovery_token");
const hasRecoveryFragment = inviteFragment.has("recovery_token") ||
  inviteFragment.get("type") === "recovery";
if (hasInviteFragment || hasRecoveryFragment) {
  const cleanUrl = new URL(window.location.href);
  cleanUrl.hash = "";
  history.replaceState(null, "", cleanUrl);
}

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  { auth: { detectSessionInUrl: !hasInviteFragment && !hasRecoveryFragment } }
);

let profileRequest;
db.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED") profileRequest = null;
});

window.TeamFosterAuth = {
  async recordActivity(action) {
    const { error } = await db.rpc("record_team_foster_activity", { activity_action: action });
    return !error;
  },

  async developerActivity(beforeId = null) {
    const { data, error } = await db.rpc("developer_team_foster_activity", { before_id: beforeId });
    if (error) throw error;
    return data;
  },

  async developerAthletes() {
    const { data, error } = await db.rpc("developer_team_foster_athletes");
    if (error) throw error;
    return data;
  },

  async developerAthletePreview(accountId, start, end) {
    const { data, error } = await db.rpc("developer_team_foster_athlete", {
      target_athlete: accountId, start_day: start, end_day: end
    });
    if (error) throw error;
    return data;
  },

  async login(identifier, password) {
    const value = identifier.trim();
    const email = value.includes("@") ? value : value.toLowerCase() + "@accounts.team-foster.invalid";
    const { data, error } =
      await db.auth.signInWithPassword({
        email: email.trim(),
        password
      });

    if (error) throw error;
    return data;
  },

  async requestPasswordReset(email) {
    const redirectTo = new URL("/", window.location.origin).href;
    const { error } = await db.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) throw error;
  },

  async acceptRecovery() {
    const access_token = inviteFragment.get("access_token");
    const refresh_token = inviteFragment.get("refresh_token");
    if (!recoveryToken && (!access_token || !refresh_token)) throw new Error("Enlace inválido");
    const { data, error } = recoveryToken
      ? await db.auth.verifyOtp({ token_hash: recoveryToken, type: "recovery" })
      : await db.auth.setSession({ access_token, refresh_token });
    if (error || !data.session || !data.user) throw error ?? new Error("Enlace inválido");
    return data.user.id;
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

  profile() {
    if (!profileRequest) {
      const pending = this.fetchProfile().finally(() => {
        if (profileRequest === pending) profileRequest = null;
      });
      profileRequest = pending;
    }
    return profileRequest;
  },

  async fetchProfile() {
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

    return {
      ...data,
      accountCreatedAt: user.created_at,
      accountEmail: user.app_metadata?.team_foster_username ? null : user.email,
      username: user.app_metadata?.team_foster_username,
      mustChangePassword: user.app_metadata?.must_change_password === true,
      developerAccess: user.app_metadata?.team_foster_developer === true,
      planView: user.user_metadata?.team_foster_plan_view,
      nextRace: user.user_metadata?.team_foster_next_race,
      theme: user.user_metadata?.team_foster_theme,
      notificationPreferences: user.user_metadata?.team_foster_notifications
    };
  },

  async paces(accountId) {
    const profile = await this.profile();
    if (!profile || profile.id !== accountId) throw new Error("La sesión cambió");
    const [{ data, error }, { data: groupPaces, error: paceError }] = await Promise.all([
      db.from("paces").select("ccs,ccm,ccr").eq("athlete_id", profile.id).maybeSingle(),
      db.rpc("my_published_plan_paces")
    ]);

    if (error) throw error;
    if (paceError && !data) throw paceError;
    return { ...data, ...groupPaces };
  },

  async devicePush(action, fields) {
    const { data, error } = await db.functions.invoke("push-notifications", { body: { action, ...fields } });
    if (error) {
      const status = error.context?.status;
      throw new Error(status === 401 || status === 403
        ? "La sesión no pudo autorizar los avisos. Volvé a iniciar sesión."
        : status === 503 ? "El servicio de avisos todavía no está disponible."
        : "No se pudo guardar la configuración de avisos. Reintentá.");
    }
    return data;
  },

  async manualAthlete(action, fields) {
    if (action !== "complete") await this.requireAdmin();
    const { data, error } = await db.functions.invoke("manual-athlete", { body: { action, ...fields } });
    if (error) {
      const details = await error.context?.json?.().catch(() => null);
      throw new Error(details?.message || "No se pudo completar la operación.");
    }
    if (action === "complete") {
      const { error: refreshError } = await db.auth.refreshSession();
      if (refreshError) throw refreshError;
    }
    if (action === "complete" || action === "create") this.recordActivity(action === "complete" ? "account_activated" : "athlete_created").catch(() => {});
    return data;
  },

  async groupPlans(fields) {
    await this.requireAdmin();
    const { data, error } = await db.rpc(fields ? "admin_save_group_plan" : "admin_group_plans", fields);
    if (error) throw error;
    if (fields) this.recordActivity(fields.publish ? "plan_published" : "plan_draft_saved").catch(() => {});
    return data;
  },

  async removeLatestGroupPlan(planId, updatedAt) {
    // The RPC checks the active administrator with the current session.
    const { error } = await db.rpc("admin_remove_latest_group_plan", {
      target_plan: planId, expected_updated_at: updatedAt
    });
    if (error) throw error;
    this.recordActivity("plan_removed").catch(() => {});
  },

  async planMembers(group) {
    await this.requireAdmin();
    const { data, error } = await db.rpc("admin_plan_members", { group_id: group });
    if (error) throw error;
    return data;
  },

  async saveOwnPlanDetails(alias, group) {
    await this.requireAdmin();
    const { error } = await db.rpc("admin_set_my_plan_details", { requested_alias: alias, requested_group: group });
    if (error) throw error;
    this.recordActivity("plan_details_updated").catch(() => {});
  },

  async savePatricioPlan(alias, group) {
    await this.requireAdmin();
    const { error } = await db.rpc("developer_set_patricio_plan", {
      requested_alias: alias, requested_group: group
    });
    if (error) throw error;
    this.recordActivity("plan_details_updated").catch(() => {});
  },

  async adminWorkoutReport(startDay, endDay) {
    await this.requireAdmin();
    const { data, error } = await db.rpc("admin_workout_report", { start_day: startDay, end_day: endDay });
    if (error) throw error;
    return data;
  },

  async adminDuesStarts() {
    await this.requireAdmin();
    const { data, error } = await db.rpc("admin_dues_start_months");
    if (error) throw error;
    return new Map(data.map(row => [row.athlete_id, row.first_month.slice(0, 7)]));
  },

  async adminAthleteDetails(athleteId, month) {
    await this.requireAdmin();
    const { data, error } = await db.rpc(athleteId ? "admin_athlete_dues_history" : month
      ? "admin_athlete_dues_month" : "admin_athlete_contacts", athleteId ? { target_athlete: athleteId }
      : month ? { month_key: month } : undefined);
    if (error) throw error;
    return data;
  },

  async savePersonalDetails(accountId, name, birthDate) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const { error } = await db.rpc("update_my_athlete_details", {
      requested_name: name,
      requested_birth_date: birthDate || null
    });
    if (error) throw error;
    this.recordActivity("profile_updated").catch(() => {});
  },

  async avatar(accountId) {
    const { data, error } = await db.storage.from("athlete-avatars")
      .createSignedUrl(accountId + "/avatar", 300);
    if (error) throw error;
    return data.signedUrl;
  },

  async uploadAvatar(accountId, file) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const { error } = await db.storage.from("athlete-avatars")
      .upload(accountId + "/avatar", file, { upsert: true, cacheControl: "0" });
    if (error) throw error;
    this.recordActivity("avatar_updated").catch(() => {});
  },

  async changePassword(accountId, password) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const { error } = await db.auth.updateUser({ password });
    if (error) throw error;
    this.recordActivity("password_changed").catch(() => {});
  },

  async requireAdmin() {
    const profile = await this.profile();
    if (profile?.active !== true || profile.role !== "admin" || profile.mustChangePassword) {
      throw Object.assign(new Error("Tu cuenta no tiene permisos de administrador."), {
        code: "42501"
      });
    }
  },

  async inviteAthlete(name, email) {
    await this.requireAdmin();
    const { data, error } = await db.functions.invoke("invite-athlete", {
      body: { name, email }
    });
    if (error) {
      const body = await error.context?.json?.().catch(() => null);
      throw new Error(body?.message ?? "No se pudo enviar la invitación. Reintentá.");
    }
    this.recordActivity("athlete_invited").catch(() => {});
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
    this.recordActivity("account_activated").catch(() => {});
  },

  async athletes({ includeAdmins = false } = {}) {
    await this.requireAdmin();
    const athletes = [];
    const [contactRows, testAccounts] = await Promise.all([
      db.rpc("admin_athlete_contacts"),
      db.rpc("admin_athlete_test_accounts")
    ]);
    if (contactRows.error) throw contactRows.error;
    if (testAccounts.error) throw testAccounts.error;
    const contacts = new Map(contactRows.data.map(contact => [contact.id, contact]));
    const testIds = new Set(testAccounts.data);
    const batchSize = 100;
    for (let offset = 0; ; offset += batchSize) {
      const query = db.from("profiles")
        .select("id,full_name,group_number,active,dues_exempt,plan_alias,role,paces(ccs,ccm,ccr)");
      if (!includeAdmins) query.neq("role", "admin");
      const { data, error } = await query.order("full_name")
        .order("id")
        .range(offset, offset + batchSize - 1);

      if (error) throw error;
      athletes.push(...data.map(athlete => ({ ...athlete, ...contacts.get(athlete.id), isTest: testIds.has(athlete.id) })));
      if (data.length < batchSize) return athletes;
    }
  },

  async duesEnabled() {
    const { data, error } = await db.rpc("team_foster_dues_enabled");
    if (error) throw error;
    return data === true;
  },

  async setDuesEnabled(enabled) {
    const { data, error } = await db.rpc("developer_set_team_foster_dues", { requested_enabled: enabled });
    if (error) throw error;
    return data === true;
  },

  async saveAthlete(fields) {
    await this.requireAdmin();
    const { error } = await db.rpc(Object.hasOwn(fields, "november_paid")
      ? "admin_update_athlete_with_legacy_dues" : "admin_update_athlete_profile", fields);
    if (error) throw error;
    this.recordActivity("athlete_updated").catch(() => {});
  },

  async savePreferences(accountId, key, value) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const metadataKey = {
      planView: "team_foster_plan_view",
      nextRace: "team_foster_next_race",
      theme: "team_foster_theme",
      notificationPreferences: "team_foster_notifications"
    }[key];
    if (!metadataKey) throw new Error("Preferencia no válida");
    const { error } = await db.auth.updateUser({ data: { [metadataKey]: value } });
    if (error) throw error;
    if (key === "nextRace") return;
    const action = key === "theme" ? (value === "light" ? "light_theme" : "dark_theme") :
      key === "planView" ? "plan_view" : "push_preferences";
    this.recordActivity(action).catch(() => {});
  },

  async teamRaces() {
    const { data, error } = await db.from("team_foster_races")
      .select("id,name,cover_title,race_month,race_date,distance,city,website,logo,photo")
      .order("race_month").order("race_date", { nullsFirst: false }).order("id");
    if (error) throw error;
    return data;
  },

  async suggestTeamRace(suggestion) {
    const { error } = await db.from("team_foster_race_suggestions").insert(suggestion);
    if (error) throw error;
  },

  async teamRaceSuggestions() {
    const { data, error } = await db.from("team_foster_race_suggestions")
      .select("id,name,proposed_date,city,website,created_at").is("race_id", null)
      .order("created_at");
    if (error) throw error;
    return data;
  },

  async pendingTeamRaceSuggestions() {
    const { count, error } = await db.from("team_foster_race_suggestions")
      .select("id", { count: "exact", head: true }).is("race_id", null);
    if (error) throw error;
    return count;
  },

  async publishTeamRaceSuggestion(id, race) {
    await this.requireAdmin();
    const { error } = await db.rpc("publish_team_foster_race_suggestion", { suggestion_id:id, race_data:race });
    if (error) throw error;
  },

  async saveTeamRace(id, race) {
    await this.requireAdmin();
    const table = db.from("team_foster_races");
    const operation = id == null ? table.insert(race) : table.update(race).eq("id", id);
    const { error } = await operation.select("id").single();
    if (error) throw error;
  },

  async workouts(accountId, start, end) {
    const workouts = [];
    const batchSize = 100;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await db.from("athlete_workouts")
        .select("id,group_plan_id,workout_date,title,description,is_rest,planned_km,workout_completions(actual_km,perceived_effort)")
        .eq("athlete_id", accountId)
        .gte("workout_date", start)
        .lte("workout_date", end)
        .order("workout_date")
        .order("id")
        .range(offset, offset + batchSize - 1);
      if (error) throw error;
      workouts.push(...data);
      if (data.length < batchSize) break;
    }
    if (start <= "2026-12-20" && end >= "2026-12-07") {
      const { data, error } = await db.from("vacation_runs")
        .select("run_date,actual_km,perceived_effort").eq("athlete_id",accountId)
        .gte("run_date",start).lte("run_date",end).order("run_date");
      if (error) throw error;
      workouts.push(...data.map(run => ({
        id: "vacation-" + run.run_date, workout_date: run.run_date,
        title: "Carrera de vacaciones", is_vacation_run: true, workout_completions: run
      })));
      workouts.sort((a,b) => a.workout_date.localeCompare(b.workout_date));
    }
    return workouts;
  },

  async saveVacationRun(accountId, date, distance, effort) {
    const profile = await this.profile();
    if (profile?.id !== accountId || profile.mustChangePassword) throw new Error("La sesión cambió");
    const { error } = await db.rpc("save_my_vacation_run", {
      run_day: date, run_km: distance, effort_level: effort
    });
    if (error) throw error;
    this.recordActivity("workout_saved").catch(() => {});
  },

  async resetWorkoutProgress(accountId) {
    const profile = await this.profile();
    if (profile?.id !== accountId || profile.mustChangePassword) throw new Error("La sesión cambió");
    const { error } = await db.rpc("reset_my_workout_progress_with_vacation");
    if (error) throw error;
    this.recordActivity("progress_reset").catch(() => {});
  },

  async saveWorkoutCompletion(accountId, workoutId, distance, usePlannedDistance, effort) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const { error } = await db.rpc(effort ? "save_my_workout_completion_with_effort" : "save_my_workout_completion", {
      target_workout: workoutId,
      requested_km: distance,
      use_planned_distance: usePlannedDistance,
      ...(effort ? { effort_level: effort } : {})
    });
    if (error) throw error;
    this.recordActivity("workout_saved").catch(() => {});
  },

  async payments(accountId) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const firstMonth = duesFirstMonth(profile.accountCreatedAt);
    if (profile.dues_exempt) return { exempt: true, payments: [], firstMonth };

    const [{ data, error }, rate] = await Promise.all([db
      .from("payments")
      .select("period,amount,paid,reported_at")
      .eq("athlete_id", accountId)
      .order("period", { ascending: false }), db.rpc("team_foster_current_dues_rate")]);
    if (error) throw error;
    return { exempt: false, payments: data, firstMonth, rate: rate.data };
  },

  async reportDuesPayment(accountId, month) {
    const profile = await this.profile();
    if (profile?.id !== accountId) throw new Error("La sesión cambió");
    const { error } = await db.rpc("report_my_dues_payment", { month_key: month });
    if (error) throw error;
    this.recordActivity("payment_reported").catch(() => {});
  },

  async adminDues(action = "overview", fields = {}) {
    await this.requireAdmin();
    const rpc = {
      overview: "admin_dues_overview",
      confirm: "admin_confirm_dues_payment",
      rate: "admin_set_dues_rate",
      exemption: "admin_set_dues_exemption"
    }[action];
    const { data, error } = await db.rpc(rpc, fields);
    if (error) throw error;
    if (action !== "overview") this.recordActivity("payment_managed").catch(() => {});
    return data;
  }
};
