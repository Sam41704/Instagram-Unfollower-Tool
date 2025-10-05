
import React, { useCallback, useMemo, useState } from "react";
import JSZip from "jszip";
import { Upload, Trash2, Loader2, Filter, RefreshCw, Wrench, Bug } from "lucide-react";

export default function App() {
  const [zipFile, setZipFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [filter, setFilter] = useState("");

  // Review/adjust UI
  const [showReview, setShowReview] = useState(false);
  const [reviewTab, setReviewTab] = useState("followers"); // 'followers' | 'following'

  // Debug info
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugInfo, setDebugInfo] = useState({ files: [], notes: [] });

  const handleFile = (file) => {
    setZipFile(file);
    setError(null);
    setFollowers([]);
    setFollowing([]);
    setDebugInfo({ files: [], notes: [] });
  };

  const parseZip = useCallback(async () => {
    if (!zipFile) return;
    setLoading(true);
    setError(null);
    const dbg = { files: [], notes: [] };
    try {
      const arrayBuffer = await zipFile.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);

      const entries = [];
      zip.forEach((relativePath, file) => {
        const lower = relativePath.toLowerCase();
        const looksHtml = lower.endsWith(".html") || /followers?_\d+$/.test(lower) || /\bfollowing$/.test(lower);
        if (looksHtml) entries.push({ path: relativePath, file });
      });
      if (entries.length === 0) throw new Error("No HTML files found in ZIP. Re-download as HTML format.");

      const followersCandidates = entries.filter((e) => isFollowersFile(e.path));
      const followingCandidates = entries.filter((e) => isFollowingFile(e.path));

      dbg.files = [
        ...followersCandidates.map((f) => ({ role: "followers", path: f.path })),
        ...followingCandidates.map((f) => ({ role: "following", path: f.path })),
      ];

      const followerUsernames = new Set();
      for (const cand of followersCandidates) {
        try {
          const html = await cand.file.async("string");
          const scoped = extractFromMainList(html, "followers");
          if (scoped.length > 0) {
            dbg.notes.push(`Followers scoped parse from ${cand.path}: ${scoped.length}`);
            scoped.forEach((u) => followerUsernames.add(u));
          } else {
            const strict = extractUsernamesStrict(html);
            dbg.notes.push(`Followers fallback strict parse from ${cand.path}: ${strict.length}`);
            strict.forEach((u) => followerUsernames.add(u));
          }
        } catch (e) { dbg.notes.push(`Failed followers parse: ${cand.path}`); }
      }

      const followingUsernames = new Set();
      for (const cand of followingCandidates) {
        try {
          const html = await cand.file.async("string");
          const scoped = extractFromMainList(html, "following");
          if (scoped.length > 0) {
            dbg.notes.push(`Following scoped parse from ${cand.path}: ${scoped.length}`);
            scoped.forEach((u) => followingUsernames.add(u));
          } else {
            const strict = extractUsernamesStrict(html);
            dbg.notes.push(`Following fallback strict parse from ${cand.path}: ${strict.length}`);
            strict.forEach((u) => followingUsernames.add(u));
          }
        } catch (e) { dbg.notes.push(`Failed following parse: ${cand.path}`); }
      }

      setDebugInfo(dbg);

      if (followerUsernames.size === 0 || followingUsernames.size === 0) {
        const missing = [];
        if (followerUsernames.size === 0) missing.push("followers");
        if (followingUsernames.size === 0) missing.push("following");
        const msg = missing.length === 2
          ? "Found files but couldn't extract usernames from either list. Try the HTML export again (All time)."
          : `Found the ${missing[0]} file but couldn't extract usernames. Try the HTML export again (All time).`;
        throw new Error(msg);
      }

      setFollowers(Array.from(followerUsernames).sort());
      setFollowing(Array.from(followingUsernames).sort());
    } catch (e) {
      console.error(e);
      setError(e?.message || "Failed to read ZIP");
    } finally {
      setLoading(false);
    }
  }, [zipFile]);

  // Derived sets for list math
  const followerSet = useMemo(() => new Set(followers.map((n) => n.toLowerCase())), [followers]);
  const followingSet = useMemo(() => new Set(following.map((n) => n.toLowerCase())), [following]);

  const notFollowingYouBack = useMemo(() => sortAlpha([...difference(followingSet, followerSet)]), [followerSet, followingSet]);
  const youDontFollowBack = useMemo(() => sortAlpha([...difference(followerSet, followingSet)]), [followerSet, followingSet]);

  const applyFilter = (list) => {
    if (!filter.trim()) return list;
    const q = filter.trim().toLowerCase();
    return list.filter((u) => u.toLowerCase().includes(q));
  };

  const removeUser = (listName, user) => {
    if (listName === "followers") {
      setFollowers((prev) => prev.filter((u) => u !== user));
    } else {
      setFollowing((prev) => prev.filter((u) => u !== user));
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 p-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-2xl font-bold tracking-tight">Instagram (HTML Export Only)</h1>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Filter usernames…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-56 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-slate-400 focus:outline-none"
            />
            <button
              onClick={() => setFilter("")}
              className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" /> Clear
            </button>
            <button
              onClick={() => setShowReview((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50"
              title="Review & adjust parsed lists"
            >
              <Wrench className="h-4 w-4" /> Review lists
            </button>
            <button
              onClick={() => setDebugOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50"
              title="Show debug info"
            >
              <Bug className="h-4 w-4" /> Debug
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <UploadCard zipFile={zipFile} onPick={handleFile} onParse={parseZip} loading={loading} error={error} />
          <StatsCard title="Followers" count={followers.length} subtitle="People who follow you" />
          <StatsCard title="Following" count={following.length} subtitle="People you follow" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ListCard
            title="Not following you back"
            description="You follow them; they don't follow you."
            rows={applyFilter(notFollowingYouBack)}
            total={notFollowingYouBack.length}
            listName="following"
            onRemove={removeUser}
          />
          <ListCard
            title="You don't follow back"
            description="They follow you; you don't follow them."
            rows={applyFilter(youDontFollowBack)}
            total={youDontFollowBack.length}
            listName="followers"
            onRemove={removeUser}
          />
        </div>

        {showReview && (
          <div className="mt-8 rounded-2xl border bg-white p-6">
            <div className="mb-3 flex items-center gap-3">
              <button
                className={"rounded-xl px-3 py-1 text-sm border " + (true ? "bg-slate-900 text-white" : "bg-white")}
              >
                Review parsed lists
              </button>
              <span className="text-slate-500 text-sm">Click a username to remove it from the parsed list.</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ReviewList title={"Followers (" + followers.length + ")"} rows={followers} listName="followers" onRemove={removeUser} />
              <ReviewList title={"Following (" + following.length + ")"} rows={following} listName="following" onRemove={removeUser} />
            </div>
          </div>
        )}

        {debugOpen && (
          <div className="mt-8 rounded-2xl border bg-white p-6 text-sm">
            <h3 className="font-semibold mb-2">Debug</h3>
            <pre className="whitespace-pre-wrap">
{JSON.stringify(debugInfo, null, 2)}
            </pre>
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-slate-500">
          <p>Only HTML exports are supported. Parser tries section-scoped first, then strict fallback.</p>
        </footer>
      </div>
    </div>
  );
}

function UploadCard({ zipFile, onPick, onParse, loading, error }) {
  return (
    <div className="rounded-2xl bg-white shadow-sm border">
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Upload Instagram export (.zip)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Export as <b>HTML</b>: Instagram → Settings → Account Center → Your information & permissions → Download your information → Connections → Followers and following.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <label className="inline-flex cursor-pointer items-center rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm shadow-sm hover:bg-slate-50">
            <Upload className="mr-2 h-4 w-4" />
            <input
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            />
            {zipFile ? <span className="font-medium">{zipFile.name}</span> : <span>Choose ZIP…</span>}
          </label>
          {zipFile && (
            <button
              onClick={() => onPick(null)}
              className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50"
            >
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          )}
          <button
            onClick={onParse}
            disabled={!zipFile || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-2 text-sm rounded-2xl disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />}
            Parse
          </button>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        {zipFile && (
          <p className="mt-2 text-xs text-slate-500">Selected file size: {(zipFile.size / (1024 * 1024)).toFixed(2)} MB</p>
        )}
      </div>
    </div>
  );
}

function StatsCard({ title, count, subtitle, children }) {
  return (
    <div className="rounded-2xl bg-white shadow-sm border">
      <div className="p-6">
        {subtitle && <p className="text-xs uppercase tracking-wide text-slate-500">{subtitle}</p>}
        <h3 className="mt-1 text-xl font-semibold">{title}</h3>
        <p className="mt-3 text-4xl font-bold tabular-nums">{count.toLocaleString()}</p>
        {children}
      </div>
    </div>
  );
}

function ListCard({ title, description, rows, total, listName, onRemove }) {
  return (
    <div className="rounded-2xl bg-white shadow-sm border">
      <div className="p-6">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold">{title}</h3>
            {description && <p className="text-sm text-slate-600">{description}</p>}
          </div>
        </div>

        <p className="mb-2 text-sm text-slate-500">{total.toLocaleString()} total</p>

        <div className="max-h-80 overflow-auto rounded-xl border bg-white">
          {rows.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">No items to show yet.</div>
          ) : (
            <ul className="divide-y">
              {rows.map((u) => (
                <li key={u} className="px-4 py-2 text-sm font-mono flex items-center justify-between">
                  <span>@{u}</span>
                  <button onClick={() => onRemove(listName, u)} className="rounded-xl border bg-white px-2 py-1 text-xs hover:bg-slate-50">Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function ReviewList({ title, rows, listName, onRemove }) {
  return (
    <div>
      <h4 className="text-sm font-semibold mb-2">{title}</h4>
      <div className="max-h-80 overflow-auto rounded-xl border">
        {rows.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">Empty</div>
        ) : (
          <ul className="divide-y">
            {rows.map((u) => (
              <li key={u} className="px-4 py-2 text-sm font-mono flex items-center justify-between">
                <span>@{u}</span>
                <button onClick={() => onRemove(listName, u)} className="rounded-xl border bg-white px-2 py-1 text-xs hover:bg-slate-50">Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ------- helpers -------
function sortAlpha(arr) { return arr.sort((a, b) => a.localeCompare(b)); }
function difference(a, b) {
  const out = [];
  a.forEach((v) => { if (!b.has(v)) out.push(v); });
  return out;
}

// Strict anchor-based parsing used as fallback
function extractUsernamesStrict(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = new Set();
  const anchors = Array.from(doc.querySelectorAll("a[href*='instagram.com/']"));
  for (const a of anchors) {
    const href = a.getAttribute("href") || "";
    const text = (a.textContent || "").trim().toLowerCase();
    try {
      const url = new URL(href);
      const host = (url.host || "").toLowerCase();
      if (!host.includes("instagram.com")) continue;
      const parts = url.pathname.split("/").filter(Boolean);
      let candidate = "";
      if (parts.length === 1) candidate = parts[0];
      else if (parts.length === 2 && parts[0] === "_u") candidate = parts[1];
      else continue;
      candidate = candidate.toLowerCase();
      if (!/^[a-z0-9._]{1,30}$/.test(candidate)) continue;
      const banned = new Set(["explore","p","reel","reels","stories","accounts","about","legal","directory","web","help","privacy","terms","developer","press"]);
      if (banned.has(candidate)) continue;
      if (text !== candidate && !text.endsWith("/"+candidate) && !text.endsWith(candidate)) continue;
      out.add(candidate);
    } catch {}
  }
  return Array.from(out);
}

// Section-scoped parsing: find the main list under a "Followers" or "Following" heading
function extractFromMainList(html, mode) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const text = (s) => (s || "").trim().toLowerCase();
  const isModeHeading = (el) => {
    const t = text(el.textContent);
    if (mode === "followers") return t.includes("followers");
    if (mode === "following") return t.includes("following");
    return false;
  };
  // find nearest <ul> after the heading
  const headings = Array.from(doc.querySelectorAll("h1, h2, h3, h4"));
  for (const h of headings) {
    if (!isModeHeading(h)) continue;
    // walk forward to find first <ul>
    let cur = h.nextElementSibling;
    while (cur && cur !== document.body) {
      if (cur.tagName && cur.tagName.toLowerCase() === "ul") {
        return extractUsernamesFromList(cur);
      }
      cur = cur.nextElementSibling;
    }
  }
  // If no heading found, try any <ul> with many <li>
  const uls = Array.from(doc.querySelectorAll("ul")).sort((a,b) => (b.querySelectorAll("li").length - a.querySelectorAll("li").length));
  if (uls.length) {
    return extractUsernamesFromList(uls[0]);
  }
  return [];
}

// Extract usernames only from anchors inside a given <ul>
function extractUsernamesFromList(ul) {
  const out = new Set();
  const anchors = Array.from(ul.querySelectorAll("a[href*='instagram.com/']"));
  for (const a of anchors) {
    const href = a.getAttribute("href") || "";
    const label = (a.textContent || "").trim().toLowerCase();
    try {
      const url = new URL(href);
      const host = (url.host || "").toLowerCase();
      if (!host.includes("instagram.com")) continue;
      const parts = url.pathname.split("/").filter(Boolean);
      let candidate = "";
      if (parts.length === 1) candidate = parts[0];
      else if (parts.length === 2 && parts[0] === "_u") candidate = parts[1];
      else continue;
      candidate = candidate.toLowerCase();
      if (!/^[a-z0-9._]{1,30}$/.test(candidate)) continue;
      const banned = new Set(["explore","p","reel","reels","stories","accounts","about","legal","directory","web","help","privacy","terms","developer","press"]);
      if (banned.has(candidate)) continue;
      if (label !== candidate && !label.endsWith("/"+candidate) && !label.endsWith(candidate)) continue;
      out.add(candidate);
    } catch {}
  }
  return Array.from(out);
}

function isFollowersFile(p) {
  const s = p.toLowerCase();
  return (
    s.includes("followers_and_following/followers_1") ||
    s.includes("connections/followers_and_following/followers_1") ||
    s.endsWith("followers_1.html")
  );
}

function isFollowingFile(p) {
  const s = p.toLowerCase();
  return (
    s.includes("followers_and_following/following") ||
    s.includes("connections/followers_and_following/following") ||
    s.endsWith("following.html")
  );
}
