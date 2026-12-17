const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
const authView = $("authView");
const appView = $("appView");
const loginForm = $("loginForm");
const registerForm = $("registerForm");
const loginSection = $("loginSection");
const registerSection = $("registerSection");
let captchaCode = "";
let currentUser = null;
let currentProfile = null;

function normalizePhone(value) {
  let phone = value.replace(/\D/g, "");
  if (phone.startsWith("63")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = phone.slice(1);
  if (!/^9\d{9}$/.test(phone)) throw new Error("Enter a valid Philippine mobile number.");
  return phone;
}
function internalIdentifier(phone) { return `${phone}@alphareturn.invalid`; }
function generateCaptcha() {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  captchaCode = Array.from({ length: 5 }, () => characters[Math.floor(Math.random() * characters.length)]).join("");
  $("captchaText").textContent = captchaCode;
}
function setMessage(id, message, error = false) {
  $(id).textContent = message;
  $(id).classList.toggle("error", error);
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
}
function showApp() {
  authView.hidden = true;
  appView.hidden = false;
  document.body.classList.add("dashboard-mode");
}
function showAuth() {
  appView.hidden = true;
  authView.hidden = false;
  document.body.classList.remove("dashboard-mode");
}
function navigate(page) {
  const allowed = ["hub", "plans", "network", "account", "admin"];
  if (!allowed.includes(page) || (page === "admin" && currentProfile?.role !== "admin")) page = "hub";
  document.querySelectorAll(".page-section").forEach((section) => { section.hidden = section.id !== `page-${page}`; });
  document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.page === page));
  const titles = { hub: "Member Hub", plans: "Plan details", network: "Network", account: "My account", admin: "Admin overview" };
  $("pageHeading").textContent = titles[page];
  $("breadcrumb").textContent = page.toUpperCase();
  location.hash = page;
  $("sidebar").classList.remove("open");
  if (page === "admin") loadAdminData();
}
async function loadProfile(user) {
  const { data, error } = await db.from("profiles").select("id, full_name, role, created_at, username").eq("id", user.id).single();
  if (error) throw new Error(`Could not load your profile: ${error.message}`);
  return data;
}
async function loadMemberData() {
  const [plans, investments, points, withdrawals, renewals] = await Promise.all([
    db.from("investment_plans").select("id,name,description,minimum_amount,term_days,terms_text,active,created_at").eq("active", true).order("created_at", { ascending: false }),
    db.from("investments").select("id,plan_id,principal,start_date,maturity_date,status,created_at").eq("member_id", currentUser.id).order("created_at", { ascending: false }),
    db.from("points_ledger").select("id,points_change,reason,created_at").eq("member_id", currentUser.id).order("created_at", { ascending: false }),
    db.from("withdrawal_requests").select("id,amount,status,requested_at").eq("member_id", currentUser.id).order("requested_at", { ascending: false }),
    db.from("renewal_requests").select("id,investment_id,status,requested_at").eq("member_id", currentUser.id).order("requested_at", { ascending: false })
  ]);
  for (const result of [plans, investments, points, withdrawals, renewals]) if (result.error) console.warn("Some account data could not be loaded:", result.error.message);
  const planRows = plans.data || [];
  const investmentRows = investments.data || [];
  const pointRows = points.data || [];
  const withdrawalRows = withdrawals.data || [];
  const renewalRows = renewals.data || [];
  const requests = [...withdrawalRows.map((r) => ({ ...r, kind: "Withdrawal" })), ...renewalRows.map((r) => ({ ...r, kind: "Renewal" }))];
  $("investmentCount").textContent = investmentRows.length;
  $("pointsCount").textContent = pointRows.length;
  $("requestCount").textContent = requests.filter((r) => !["completed", "rejected", "cancelled"].includes(String(r.status).toLowerCase())).length;
  $("plansList").innerHTML = planRows.length ? planRows.map((plan) => `<article class="plan-card"><div class="plan-top"><span class="plan-tag">PLAN INFORMATION</span><span class="active-tag">Active listing</span></div><h3>${escapeHTML(plan.name)}</h3><p>${escapeHTML(plan.description || "No description provided.")}</p><div class="plan-meta"><span>Minimum amount<strong>${money(plan.minimum_amount)}</strong></span><span>Term<strong>${escapeHTML(plan.term_days)} days</strong></span></div><div class="plan-terms"><b>Terms</b><p>${escapeHTML(plan.terms_text || "No terms have been added.")}</p></div></article>`).join("") : `<div class="panel empty-panel"><h3>No active plan information</h3><p>There are currently no active plan listings.</p></div>`;
  const recent = investmentRows.slice(0, 4);
  $("recentRecords").innerHTML = recent.length ? recent.map((r) => `<div class="record-item"><div><strong>Record ${escapeHTML(r.id.slice(0, 8))}</strong><small>${formatDate(r.created_at)} · Principal ${money(r.principal)}</small></div><span class="record-status">${escapeHTML(r.status || "Recorded")}</span></div>`).join("") : `<p class="muted">No investment records found on this account.</p>`;
  const combined = [
    ...investmentRows.map((r) => ({ title: `Record ${r.id.slice(0, 8)}`, detail: `Principal ${money(r.principal)} · ${formatDate(r.created_at)}`, status: r.status })),
    ...pointRows.map((r) => ({ title: escapeHTML(r.reason || "Points entry"), detail: `${escapeHTML(r.points_change)} points · ${formatDate(r.created_at)}`, status: "Ledger" })),
    ...requests.map((r) => ({ title: `${r.kind} request`, detail: `${r.amount !== undefined ? money(r.amount) : "Renewal request"} · ${formatDate(r.requested_at)}`, status: r.status }))
  ];
  $("accountRecords").innerHTML = combined.length ? combined.slice(0, 12).map((r) => `<div class="record-item"><div><strong>${r.title}</strong><small>${r.detail}</small></div><span class="record-status">${escapeHTML(r.status || "Recorded")}</span></div>`).join("") : `<p class="muted">No account history is available yet.</p>`;
}
async function loadAdminData() {
  if (currentProfile?.role !== "admin") return;
  const [profiles, plans, audits] = await Promise.all([
    db.from("profiles").select("id,full_name,username,role,created_at").order("created_at", { ascending: false }).limit(50),
    db.from("investment_plans").select("id", { count: "exact", head: true }),
    db.from("audit_logs").select("id,admin_id,action,details,created_at").order("created_at", { ascending: false }).limit(10)
  ]);
  $("adminMembers").textContent = profiles.error ? "—" : (profiles.data || []).length;
  $("adminPlans").textContent = plans.error ? "—" : (plans.count ?? 0);
  $("adminAudit").textContent = audits.error ? "—" : (audits.data || []).length;
  $("adminMemberList").innerHTML = profiles.error ? `<p class="muted">Unable to read member profiles.</p>` : (profiles.data || []).map((p) => `<div class="record-item"><div><strong>${escapeHTML(p.full_name || "Unnamed member")}</strong><small>${escapeHTML(p.username || "No username")} · ${formatDate(p.created_at)}</small></div><span class="record-status">${escapeHTML(p.role)}</span></div>`).join("") || `<p class="muted">No profiles found.</p>`;
  $("adminAuditList").innerHTML = audits.error ? `<p class="muted">Unable to read audit logs.</p>` : (audits.data || []).map((a) => `<div class="record-item"><div><strong>${escapeHTML(a.action)}</strong><small>${formatDate(a.created_at)} · ${escapeHTML(a.admin_id || "System")}</small></div></div>`).join("") || `<p class="muted">No audit activity found.</p>`;
}
async function enterDashboard(user) {
  currentUser = user;
  currentProfile = await loadProfile(user);
  showApp();
  const name = currentProfile.full_name || currentProfile.username || "Member";
  $("welcomeName").textContent = name;
  $("avatarInitial").textContent = name.trim().charAt(0).toUpperCase() || "M";
  $("profileName").textContent = currentProfile.full_name || "—";
  $("profileUsername").textContent = currentProfile.username || "—";
  $("profileRole").textContent = currentProfile.role || "Member";
  $("profileCreated").textContent = formatDate(currentProfile.created_at);
  $("joinedDate").textContent = `Joined ${formatDate(currentProfile.created_at)}`;
  document.querySelectorAll(".admin-only").forEach((el) => { el.hidden = currentProfile.role !== "admin"; });
  await loadMemberData();
  navigate(location.hash.replace("#", "") || "hub");
}

$("refreshCaptcha").addEventListener("click", generateCaptcha);
$("showRegister").addEventListener("click", (event) => { event.preventDefault(); loginSection.hidden = true; registerSection.hidden = false; setMessage("loginMessage", ""); generateCaptcha(); });
$("showLogin").addEventListener("click", (event) => { event.preventDefault(); registerSection.hidden = true; loginSection.hidden = false; setMessage("registerMessage", ""); });
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault(); setMessage("loginMessage", "Signing in…");
  try {
    const phone = normalizePhone($("loginPhone").value);
    const { data, error } = await db.auth.signInWithPassword({ email: internalIdentifier(phone), password: $("loginPassword").value });
    if (error) throw error;
    await enterDashboard(data.user);
  } catch (error) { setMessage("loginMessage", error.message || "Unable to sign in.", true); }
});
registerForm.addEventListener("submit", async (event) => {
  event.preventDefault(); setMessage("registerMessage", "Creating account…");
  try {
    const phone = normalizePhone($("registerPhone").value);
    const password = $("registerPassword").value;
    const confirmPassword = $("confirmPassword").value;
    const answer = $("captchaAnswer").value.trim().toUpperCase();
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");
    if (password !== confirmPassword) throw new Error("Passwords do not match.");
    if (answer !== captchaCode) throw new Error("Incorrect CAPTCHA. Try again.");
    const { data, error } = await db.auth.signUp({ email: internalIdentifier(phone), password, options: { data: { phone_number: phone } } });
    if (error) throw error;
    if (!data.user || !data.session) throw new Error("Account created or pending. Check Supabase email confirmation settings.");
    // The signup trigger creates the member profile. Avoid client-side role or profile privilege changes.
    setMessage("registerMessage", "Account created successfully. You can now sign in.");
    registerForm.reset(); generateCaptcha();
  } catch (error) { setMessage("registerMessage", error.message || "Unable to register.", true); generateCaptcha(); }
});
document.querySelectorAll(".nav-link").forEach((link) => link.addEventListener("click", (event) => { event.preventDefault(); navigate(link.dataset.page); }));
$("logoutButton").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();
  if (error) { $("globalMessage").textContent = `Sign out failed: ${error.message}`; return; }
  currentUser = null; currentProfile = null; showAuth(); loginForm.reset();
});
$("menuButton").addEventListener("click", () => $("sidebar").classList.toggle("open"));
db.auth.getSession().then(async ({ data, error }) => {
  if (error) return;
  if (data.session?.user) {
    try { await enterDashboard(data.session.user); }
    catch (e) { $("globalMessage").textContent = e.message; await db.auth.signOut(); showAuth(); }
  }
});
generateCaptcha();
