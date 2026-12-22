import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { normalizePlatform, toDatabasePlatform } from "./lib/platform";
import type { SupportedPlatform } from "./lib/platform";
import App from "./App";

type CloudTest = { id: string; title: string; platform: string; details: Record<string, unknown> };
type CloudProject = { id: string; name: string };
type LocalTest = { id: number; name: string; platform: SupportedPlatform; status: "Ready" | "Needs review" | "Draft"; detail: string; suite: string };

const LOCAL_KEY = "uaat.tests.v1";
const projectStorageKey = (id: string) => `${LOCAL_KEY}:${id}`;

function AuthCard({ children }: { children: ReactNode }) {
  return <main className="auth-shell"><section className="auth-card">{children}</section></main>;
}

export default function AuthGate() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<"loading" | "preview" | "auth" | "workspace">("loading");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [projectId, setProjectId] = useState("");
  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [projectName, setProjectName] = useState("My first project");
  const [cloudStatus, setCloudStatus] = useState("Connecting secure workspace…");
  const syncInFlight = useRef<Promise<boolean> | null>(null);
  const syncWorkspaceRef = useRef<() => Promise<boolean>>(async () => true);
  const lastSnapshot = useRef("");

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    async function initialize() {
      try {
        const response = await fetch("/api/config");
        if (!response.ok) throw new Error("Cloud configuration endpoint is unavailable.");
        const config = await response.json() as { configured?: boolean; url?: string; publishableKey?: string };
        if (!config.configured || !config.url || !config.publishableKey) {
          if (active) setMode("preview");
          return;
        }
        const supabase = createClient(config.url, config.publishableKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!active) return;
        setClient(supabase);
        setSession(data.session);
        setMode(data.session ? "workspace" : "auth");
        const listener = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return;
          setSession(nextSession);
          setMode(nextSession ? "workspace" : "auth");
          if (!nextSession) {
            setProjectId("");
            lastSnapshot.current = "";
            for (let index = localStorage.length - 1; index >= 0; index -= 1) {
              const key = localStorage.key(index);
              if (key === LOCAL_KEY || key?.startsWith(`${LOCAL_KEY}:`) || key?.startsWith("uaat.tests.synced.v1:") || key?.startsWith("uaat.tests.dirty.v1:")) localStorage.removeItem(key);
            }
            localStorage.removeItem("uaat.activeProjectId");
          }
        });
        subscription = listener.data.subscription;
      } catch {
        if (active) {
          setMessage("Secure cloud setup is temporarily unavailable. The local preview is still accessible.");
          setMode("preview");
        }
      }
    }
    void initialize();
    return () => { active = false; subscription?.unsubscribe(); };
  }, []);

  const activateProject = useCallback(async (id: string) => {
    if (!client) return;
    const { data: rows, error } = await client.from("test_cases").select("id,title,platform,details").eq("project_id", id);
    if (error) throw error;
    const cloudTests = ((rows || []) as CloudTest[]).flatMap(row => {
      const details = row.details || {};
      const platform = normalizePlatform(row.platform);
      const status = details.status;
      if (!platform || !Number.isFinite(Number(details.client_id)) || typeof row.title !== "string"
        || !["Ready", "Needs review", "Draft"].includes(String(status)) || typeof details.detail !== "string") return [];
      return [{ id: Number(details.client_id), name: row.title, platform, status: status as LocalTest["status"],
        detail: details.detail, suite: typeof details.suite === "string" && details.suite.trim() ? details.suite.trim() : "Unassigned" }];
    });
    const cloudSnapshot = JSON.stringify(cloudTests);
    const cacheKey = projectStorageKey(id);
    const dirtyKey = `uaat.tests.dirty.v1:${id}`;
    const hasPendingLocalChanges = localStorage.getItem(dirtyKey) === "true"
      && localStorage.getItem(cacheKey) !== null;
    if (!hasPendingLocalChanges) {
      localStorage.setItem(cacheKey, cloudSnapshot);
      localStorage.removeItem(dirtyKey);
    }
    localStorage.setItem(`uaat.tests.synced.v1:${id}`, cloudSnapshot);
    lastSnapshot.current = cloudSnapshot;
    localStorage.setItem("uaat.activeProjectId", id);
    setProjectId(id);
    setProjectName(projects.find(item => item.id === id)?.name || "Project");
    setCloudStatus("Cloud workspace connected · " + (session?.user.email || "signed in"));
  }, [client, projects, session?.user.email]);

  useEffect(() => {
    if (!client || !session?.user) return;
    let active = true;
    async function hydrateProjects() {
      try {
        const { data, error } = await client!.from("projects").select("id,name")
          .eq("owner_id", session!.user.id).order("created_at", { ascending: true });
        if (error) throw error;
        let available = (data || []) as CloudProject[];
        if (!available.length) {
          const created = await client!.from("projects").insert({ owner_id: session!.user.id, name: "My first project" }).select("id,name").single();
          if (created.error) throw created.error;
          available = [created.data as CloudProject];
        }
        if (!active) return;
        setProjects(available);
        const remembered = localStorage.getItem("uaat.activeProjectId");
        const selected = available.find(item => item.id === remembered) || available[0];
        const { data: rows, error: testsError } = await client!.from("test_cases").select("id,title,platform,details").eq("project_id", selected.id);
        if (testsError) throw testsError;
        const cloudTests = ((rows || []) as CloudTest[]).flatMap(row => {
          const details = row.details || {};
          const platform = normalizePlatform(row.platform);
          const status = details.status;
          if (!platform || !Number.isFinite(Number(details.client_id)) || typeof row.title !== "string"
            || !["Ready", "Needs review", "Draft"].includes(String(status)) || typeof details.detail !== "string") return [];
          return [{ id: Number(details.client_id), name: row.title, platform, status: status as LocalTest["status"],
            detail: details.detail, suite: typeof details.suite === "string" && details.suite.trim() ? details.suite.trim() : "Unassigned" }];
        });
        const cloudSnapshot = JSON.stringify(cloudTests);
        const cacheKey = projectStorageKey(selected.id);
        const dirtyKey = `uaat.tests.dirty.v1:${selected.id}`;
        const hasPendingLocalChanges = localStorage.getItem(dirtyKey) === "true"
          && localStorage.getItem(cacheKey) !== null;
        if (!hasPendingLocalChanges) localStorage.setItem(cacheKey, cloudSnapshot);
        localStorage.setItem(`uaat.tests.synced.v1:${selected.id}`, cloudSnapshot);
        lastSnapshot.current = cloudSnapshot;
        localStorage.setItem("uaat.activeProjectId", selected.id);
        setProjectId(selected.id);
        setProjectName(selected.name);
        setCloudStatus("Cloud workspace connected · " + (session!.user.email || "signed in"));
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load your cloud workspace.");
      }
    }
    void hydrateProjects();
    return () => { active = false; };
  }, [client, session?.user.id]);

  const selectProject = useCallback(async (id: string) => {
    if (!projects.some(item => item.id === id) || id === projectId) return;
    try {
      const saved = await syncWorkspaceRef.current();
      if (!saved) {
        setMessage("Project switch paused because the current project's latest changes could not be saved. Check the cloud connection and try again.");
        return;
      }
      await activateProject(id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not switch projects.");
    }
  }, [activateProject, projectId, projects]);

  const createProject = useCallback(async (name: string) => {
    if (!client || !session?.user || !name.trim()) return;
    const saved = await syncWorkspaceRef.current();
    if (!saved) {
      throw new Error("Project creation paused because the current project's latest changes could not be saved. Check the cloud connection and try again.");
    }
    const { data, error } = await client.from("projects").insert({ owner_id: session.user.id, name: name.trim().slice(0, 80) }).select("id,name").single();
    if (error) throw error;
    const created = data as CloudProject;
    setProjects(items => [...items, created]);
    localStorage.setItem(projectStorageKey(created.id), "[]");
    localStorage.setItem(`uaat.tests.synced.v1:${created.id}`, "[]");
    localStorage.removeItem(`uaat.tests.dirty.v1:${created.id}`);
    lastSnapshot.current = "[]";
    localStorage.setItem("uaat.activeProjectId", created.id);
    setProjectId(created.id);
    setProjectName(created.name);
    setCloudStatus("New project created · " + created.name);
  }, [client, session?.user.id]);

  const renameProject = useCallback(async (name: string) => {
    if (!client || !session?.user || !projectId || !name.trim()) return;
    const cleanName = name.trim().slice(0, 80);
    const { data, error } = await client.from("projects").update({ name: cleanName })
      .eq("id", projectId).eq("owner_id", session.user.id).select("id,name").single();
    if (error) throw error;
    const updated = data as CloudProject;
    setProjects(items => items.map(item => item.id === updated.id ? updated : item));
    setProjectName(updated.name);
    setCloudStatus("Project renamed · " + updated.name);
  }, [client, projectId, session?.user.id]);

  const syncWorkspace = useCallback(async (): Promise<boolean> => {
    if (!client || !projectId || !session?.user) return true;
    if (syncInFlight.current) return syncInFlight.current;

    const raw = localStorage.getItem(projectStorageKey(projectId));
    if (!raw || raw === lastSnapshot.current) return true;
    let localTests: LocalTest[];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.every((item: any) => item && Number.isFinite(item.id)
        && typeof item.name === "string" && ["Web", "Android", "iOS"].includes(item.platform)
        && ["Ready", "Needs review", "Draft"].includes(item.status) && typeof item.detail === "string" && (item.suite === undefined || typeof item.suite === "string"))) return false;
      localTests = parsed as LocalTest[];
    } catch { return false; }

    const task = (async (): Promise<boolean> => {
      try {
        const { data: rows, error } = await client.from("test_cases")
          .select("id,title,platform,details").eq("project_id", projectId);
        if (error) throw error;
        const existing = new Map<number, CloudTest>();
        for (const row of (rows || []) as CloudTest[]) {
          const id = Number(row.details?.client_id);
          if (Number.isFinite(id)) existing.set(id, row);
        }
        const localIds = new Set(localTests.map(test => test.id));
        for (const test of localTests) {
          const previous = existing.get(test.id);
          const payload = {
            project_id: projectId,
            title: test.name,
            platform: toDatabasePlatform(test.platform),
            details: { client_id: test.id, status: test.status, detail: test.detail, suite: test.suite || "Unassigned" }
          };
          const result = previous
            ? await client.from("test_cases").update(payload).eq("id", previous.id)
            : await client.from("test_cases").insert(payload);
          if (result.error) throw result.error;
        }
        const removed = [...existing.entries()].filter(([id]) => !localIds.has(id)).map(([, row]) => row.id);
        if (removed.length) {
          const { error: deleteError } = await client.from("test_cases").delete().in("id", removed);
          if (deleteError) throw deleteError;
        }
        lastSnapshot.current = raw;
        localStorage.setItem(`uaat.tests.synced.v1:${projectId}`, raw);
        const latestLocalSnapshot = localStorage.getItem(projectStorageKey(projectId));
        if (latestLocalSnapshot !== raw) {
          localStorage.setItem(`uaat.tests.dirty.v1:${projectId}`, "true");
          setCloudStatus("New changes were made during the save. Keeping them locally and retrying cloud sync.");
          return false;
        }
        localStorage.removeItem(`uaat.tests.dirty.v1:${projectId}`);
        setCloudStatus("All test-case changes saved to your cloud workspace.");
        return true;
      } catch (error) {
        setCloudStatus(error instanceof Error ? "Cloud save needs attention: " + error.message : "Cloud save needs attention.");
        return false;
      }
    })();

    syncInFlight.current = task;
    try {
      return await task;
    } finally {
      if (syncInFlight.current === task) syncInFlight.current = null;
    }
  }, [client, projectId, session?.user.id]);

  syncWorkspaceRef.current = syncWorkspace;

  useEffect(() => {
    if (mode !== "workspace" || !projectId) return;
    const timer = window.setInterval(() => { void syncWorkspace(); }, 1800);
    void syncWorkspace();
    return () => window.clearInterval(timer);
  }, [mode, projectId, syncWorkspace]);

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setMessage("");
    try {
      if (authMode === "signup") {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin }
        });
        if (error) throw error;
        if (!data.session) setMessage("Account created. Check your email to confirm the address, then sign in.");
        else setMessage("Account created. Loading your secure workspace…");
      } else {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client) return;
    setBusy(true);
    try {
      const saved = await syncWorkspaceRef.current();
      if (!saved) {
        setMessage("Sign out paused because the latest project changes could not be saved. Check the cloud connection and try again.");
        return;
      }
      const { error } = await client.auth.signOut();
      if (error) setMessage("Sign out could not be completed. Please retry.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign out could not be completed. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "loading") return <AuthCard><div className="auth-brand">UAAT</div><h1>Preparing your workspace</h1><p>Checking secure cloud connection…</p></AuthCard>;
  if (mode === "workspace" && !projectId && message) return <AuthCard><div className="auth-brand">UAAT</div><h1>Cloud workspace unavailable</h1><p>{message}</p><button className="auth-submit" onClick={() => window.location.reload()}>Retry connection</button></AuthCard>;
  if (mode === "workspace" && !projectId) return <AuthCard><div className="auth-brand">UAAT</div><h1>Loading your cloud workspace</h1><p>Retrieving your saved projects and test cases…</p></AuthCard>;
  if (mode === "preview") return <><div className="preview-banner">Local preview mode · Supabase configuration is incomplete, so changes stay in this browser only.{message ? " " + message : ""}</div><App /></>;
  if (mode === "auth") return <AuthCard>
    <div className="auth-brand">UAAT</div>
    <div className="auth-eyebrow">SECURE CLOUD WORKSPACE</div>
    <h1>{authMode === "signin" ? "Welcome back" : "Create your account"}</h1>
    <p>Sign in to securely save your projects and test cases across devices.</p>
    <form onSubmit={submitAuth} className="auth-form">
      <label htmlFor="uaat-email">Email address</label>
      <input id="uaat-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
      <label htmlFor="uaat-password">Password</label>
      <input id="uaat-password" type="password" autoComplete={authMode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
      <button className="auth-submit" disabled={busy}>{busy ? "Please wait…" : authMode === "signin" ? "Sign in" : "Create account"}</button>
    </form>
    {message && <div className="auth-message" role="status">{message}</div>}
    <button className="auth-switch" onClick={() => { setAuthMode(authMode === "signin" ? "signup" : "signin"); setMessage(""); }}>
      {authMode === "signin" ? "New here? Create an account" : "Already registered? Sign in"}
    </button>
    <small className="auth-footnote">Your database access is restricted by account ownership policies. Never share your password or API keys.</small>
  </AuthCard>;
  return <App key={projectId} client={client||undefined} projectId={projectId||undefined} projectName={projectName} projects={projects} onSelectProject={selectProject} onCreateProject={createProject} onRenameProject={renameProject} accountEmail={session?.user.email||""} isAuthenticated={Boolean(session)} onSignOut={()=>{void signOut();}}/>;
}
