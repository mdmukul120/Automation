"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Category } from "@/lib/types";

type Entity = "videos" | "categories" | "tutorials" | "links";

type FieldKind = "text" | "textarea" | "number" | "checkbox" | "select";

type Field = {
  key: string;
  label: string;
  kind?: FieldKind;
  placeholder?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
};

const FIELDS: Record<Entity, Field[]> = {
  videos: [
    { key: "title", label: "টাইটেল *", required: true, placeholder: "যেমন: আমার নতুন ভ্লগ" },
    { key: "video_url", label: "ভিডিও / ডেস্টিনেশন URL", placeholder: "https://youtube.com/watch?v=…" },
    { key: "embed_url", label: "এমবেড URL (অপশনাল)", placeholder: "https://www.youtube.com/embed/…" },
    { key: "thumbnail_url", label: "থাম্বনেইল URL", placeholder: "https://…/image.jpg" },
    { key: "category_id", label: "ক্যাটাগরি", kind: "select", options: [] },
    { key: "tags", label: "ট্যাগ (কমা দিয়ে)", placeholder: "music, live, 2026" },
    { key: "duration", label: "দৈর্ঘ্য", placeholder: "12:40" },
    { key: "description", label: "বর্ণনা", kind: "textarea" },
    { key: "sort_order", label: "ক্রম (sort)", kind: "number" },
    { key: "is_active", label: "সাইটে দেখাবে", kind: "checkbox" },
  ],
  categories: [
    { key: "name", label: "নাম *", required: true },
    { key: "emoji", label: "ইমোজি", placeholder: "🎬" },
    { key: "sort_order", label: "ক্রম", kind: "number" },
  ],
  tutorials: [
    { key: "title", label: "টাইটেল *", required: true },
    { key: "link_url", label: "লিংক URL" },
    { key: "thumbnail_url", label: "থাম্বনেইল URL" },
    { key: "description", label: "বর্ণনা", kind: "textarea" },
    { key: "embed_content", label: "ভেতরের কনটেন্ট (HTML)", kind: "textarea" },
    { key: "sort_order", label: "ক্রম", kind: "number" },
    { key: "is_active", label: "সাইটে দেখাবে", kind: "checkbox" },
  ],
  links: [
    { key: "title", label: "টাইটেল *", required: true },
    { key: "url", label: "URL *", required: true, placeholder: "https://t.me/…" },
    { key: "icon", label: "আইকন / ইমোজি", placeholder: "📣" },
    { key: "description", label: "বর্ণনা", kind: "textarea" },
    { key: "sort_order", label: "ক্রম", kind: "number" },
    { key: "is_active", label: "সাইটে দেখাবে", kind: "checkbox" },
  ],
};

const TAB_LABELS: Record<Entity, string> = {
  videos: "🎬 কনটেন্ট",
  categories: "🏷️ ক্যাটাগরি",
  tutorials: "🎓 টিউটোরিয়াল",
  links: "🔗 লিংক",
};

type Row = Record<string, unknown> & { id: string };

function blank(entity: Entity): Record<string, unknown> {
  const out: Record<string, unknown> = { is_active: true, sort_order: 0 };
  FIELDS[entity].forEach((field) => {
    if (field.kind === "checkbox") out[field.key] = true;
    else if (field.kind === "number") out[field.key] = 0;
    else out[field.key] = "";
  });
  return out;
}

export default function AdminPanel({
  loggedIn,
  demo,
}: {
  loggedIn: boolean;
  demo: boolean;
}) {
  const [authed, setAuthed] = useState(loggedIn);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [entity, setEntity] = useState<Entity>("videos");
  const [rows, setRows] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [draft, setDraft] = useState<Record<string, unknown>>(blank("videos"));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(
    async (target: Entity) => {
      const [listRes, catRes] = await Promise.all([
        fetch(`/api/admin/${target}`, { cache: "no-store" }),
        fetch("/api/admin/categories", { cache: "no-store" }),
      ]);
      if (listRes.status === 401) {
        setAuthed(false);
        return;
      }
      const listJson = (await listRes.json()) as { rows?: Row[] };
      setRows(listJson.rows ?? []);

      if (catRes.ok) {
        const catJson = (await catRes.json()) as { rows?: Category[] };
        setCategories(catJson.rows ?? []);
      }
    },
    [],
  );

  useEffect(() => {
    if (!authed) return;
    void load(entity);
  }, [authed, entity, load]);

  const categoryOptions = useMemo(
    () => [
      { value: "", label: "— কোনো ক্যাটাগরি নেই —" },
      ...categories.map((category) => ({ value: category.id, label: `${category.emoji ?? ""} ${category.name}`.trim() })),
    ],
    [categories],
  );

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setLoginError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (res.ok) {
      setAuthed(true);
      setPassword("");
    } else {
      setLoginError("পাসওয়ার্ড মেলেনি।");
    }
  };

  const logout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthed(false);
  };

  const startCreate = () => {
    setEditingId(null);
    setDraft(blank(entity));
    setNotice(null);
  };

  const startEdit = (row: Row) => {
    setEditingId(row.id);
    const next: Record<string, unknown> = { ...blank(entity) };
    FIELDS[entity].forEach((field) => {
      const value = row[field.key];
      next[field.key] =
        field.key === "tags" && Array.isArray(value) ? (value as string[]).join(", ") : (value ?? next[field.key]);
    });
    setDraft(next);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice(null);

    const method = editingId ? "PATCH" : "POST";
    const res = await fetch(`/api/admin/${entity}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingId ? { ...draft, id: editingId } : draft),
    });

    setBusy(false);
    if (res.ok) {
      setNotice({ kind: "ok", text: editingId ? "আপডেট হয়েছে ✓" : "যোগ হয়েছে ✓" });
      setEditingId(null);
      setDraft(blank(entity));
      await load(entity);
    } else {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice({ kind: "err", text: body.error ?? "সেভ করা যায়নি" });
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("মুছে ফেলবেন?")) return;
    setBusy(true);
    await fetch(`/api/admin/${entity}?id=${id}`, { method: "DELETE" });
    setBusy(false);
    await load(entity);
  };

  const forceSync = async () => {
    setBusy(true);
    const res = await fetch("/api/sync", { method: "POST" });
    const body = (await res.json().catch(() => ({}))) as { counts?: Record<string, number> };
    setBusy(false);
    setNotice(
      res.ok
        ? { kind: "ok", text: `সিঙ্ক সম্পন্ন — ${JSON.stringify(body.counts ?? {})}` }
        : { kind: "err", text: "সিঙ্ক ব্যর্থ" },
    );
  };

  if (!authed) {
    return (
      <div style={{ paddingTop: 60, maxWidth: 420, margin: "0 auto" }}>
        <div className="panel">
          <h1 style={{ marginTop: 0, fontSize: "1.3rem" }}>🔐 অ্যাডমিন লগইন</h1>
          <p style={{ color: "var(--muted)", fontSize: ".88rem" }}>
            পাসওয়ার্ড দিন। (প্রথমবার: Vercel-এ <code>ADMIN_PASSWORD</code> এনভায়রনমেন্ট ভ্যারিয়েবল সেট
            করুন।)
          </p>
          <form onSubmit={login}>
            <div className="field">
              <label htmlFor="pw">পাসওয়ার্ড</label>
              <input
                id="pw"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            {loginError && <div className="notice err">{loginError}</div>}
            <button className="btn" type="submit" disabled={busy}>
              {busy ? "…" : "লগইন"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="adminShell">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem", letterSpacing: "-.02em" }}>⚙️ অ্যাডমিন প্যানেল</h1>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: ".86rem" }}>
            এখানে যোগ করা কনটেন্ট সাথে সাথে সাইটে চলে যায়।
          </p>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button className="btn ghost small" onClick={forceSync} disabled={busy}>
            🔄 সিঙ্ক করুন
          </button>
          <button className="btn ghost small" onClick={logout}>
            লগআউট
          </button>
        </div>
      </div>

      {demo && (
        <div className="notice err">
          Supabase কনফিগার করা নেই — <code>SUPABASE_URL</code> ও <code>SUPABASE_SERVICE_ROLE_KEY</code> সেট
          না করলে এখান থেকে সেভ হবে না।
        </div>
      )}

      {notice && <div className={`notice ${notice.kind}`}>{notice.text}</div>}

      <div className="tabs">
        {(Object.keys(TAB_LABELS) as Entity[]).map((key) => (
          <button
            key={key}
            data-active={entity === key}
            onClick={() => {
              setEntity(key);
              setEditingId(null);
              setDraft(blank(key));
              setNotice(null);
            }}
          >
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>
          {editingId ? "এডিট করুন" : "নতুন যোগ করুন"}
        </h2>
        <form onSubmit={save}>
          <div className="grid2">
            {FIELDS[entity].map((field) => {
              const value = draft[field.key];
              if (field.kind === "checkbox") {
                return (
                  <label key={field.key} className="field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.checked })}
                      style={{ width: 18, height: 18, padding: 0 }}
                    />
                    <span style={{ textTransform: "none", letterSpacing: 0, fontSize: ".86rem", color: "var(--text)" }}>
                      {field.label}
                    </span>
                  </label>
                );
              }

              if (field.kind === "select") {
                const options = field.key === "category_id" ? categoryOptions : field.options ?? [];
                return (
                  <div key={field.key} className="field">
                    <label htmlFor={`f-${field.key}`}>{field.label}</label>
                    <select
                      id={`f-${field.key}`}
                      value={String(value ?? "")}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    >
                      {options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              return (
                <div key={field.key} className="field" style={field.kind === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
                  <label htmlFor={`f-${field.key}`}>{field.label}</label>
                  {field.kind === "textarea" ? (
                    <textarea
                      id={`f-${field.key}`}
                      value={String(value ?? "")}
                      placeholder={field.placeholder}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    />
                  ) : (
                    <input
                      id={`f-${field.key}`}
                      type={field.kind === "number" ? "number" : "text"}
                      value={String(value ?? "")}
                      placeholder={field.placeholder}
                      required={field.required}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          [field.key]: field.kind === "number" ? Number(event.target.value) : event.target.value,
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <button className="btn" type="submit" disabled={busy}>
              {busy ? "সেভ হচ্ছে…" : editingId ? "আপডেট করুন" : "যোগ করুন"}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setEditingId(null);
                  setDraft(blank(entity));
                }}
              >
                বাতিল
              </button>
            )}
          </div>
        </form>
      </section>

      <div className="adminList">
        {rows.length === 0 && <div className="empty">এখনো কিছু নেই।</div>}
        {rows.map((row) => (
          <div key={row.id} className="adminItem">
            <div className="grow">
              <b>{String(row.title ?? row.name ?? row.slug ?? row.id)}</b>
              <small>
                {row.is_active === false ? "⏸ লুকানো" : "✅ সক্রিয়"}
                {row.view_count !== undefined ? ` · 👁 ${row.view_count}` : ""}
                {row.url ? ` · ${String(row.url).slice(0, 42)}` : ""}
                {row.sort_order !== undefined ? ` · #${row.sort_order}` : ""}
              </small>
            </div>
            <button className="iconBtn" onClick={() => startEdit(row)} title="এডিট">
              ✎
            </button>
            <button className="iconBtn" onClick={() => remove(row.id)} title="ডিলিট">
              ✕
            </button>
          </div>
        ))}
      </div>

      <p style={{ color: "var(--muted)", fontSize: ".8rem", marginTop: 22 }}>
        টিপস: YouTube লিংক দিলে এমবেড নিজে থেকেই তৈরি হবে। Archive.org ডিটেইলস লিংকও অটো-এমবেড হয়।
      </p>
    </div>
  );
}
