"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Code2,
  ExternalLink,
  LoaderCircle,
  Play,
} from "lucide-react";
import VideoPlayer from "./VideoPlayer";
export default function BongoWatch({ slug }) {
  const router = useRouter();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [selected, setSelected] = useState(null),
    [season, setSeason] = useState("all"),
    [episode, setEpisode] = useState("all");
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    setSelected(null);
    setSeason("all");
    setEpisode("all");
    fetch(
      `/api/v1/mlbd/by-slug?slug=${encodeURIComponent(slug)}&all_seasons=1`,
      { signal: controller.signal },
    )
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok)
          throw Error(body.error?.message || "Unable to load streams.");
        return body;
      })
      .then(setData)
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [slug, retry]);
  const playable = (link) => ["hls", "video", "embed"].includes(link.kind);
  const streams = data?.streams || [];
  const seasons = [
    ...new Set(streams.map((s) => s.season).filter((v) => v !== null)),
  ].sort((a, b) => a - b);
  const episodes = [
    ...new Set(
      streams
        .filter((s) => season === "all" || String(s.season) === season)
        .map((s) => s.episode)
        .filter((v) => v !== null),
    ),
  ].sort((a, b) => a - b);
  const shown = streams.filter(
    (s) =>
      (season === "all" || String(s.season) === season) &&
      (episode === "all" || String(s.episode) === episode),
  );
  return (
    <main className="bongo-page">
      <header className="bongo-header">
        <Link className="brand" href="/">
          NETOUT
          <span />
        </Link>
        <Link className="secondary-button" href="/bongo">
          <ArrowLeft size={15} />
          Bongo collection
        </Link>
      </header>
      <p className="eyebrow">HAMYRA MLBD · STREAMING SLUG</p>
      <div className="bongo-heading">
        <div>
          <h1>
            {data?.title || slug.replaceAll("-", " ")}
            <span className="red-dot">.</span>
          </h1>
          <p>Server-side token authentication · Select a source to start.</p>
        </div>
        <Link
          className="secondary-button"
          href={`/api/v1/mlbd/by-slug?slug=${encodeURIComponent(slug)}&all_seasons=1`}
          target="_blank"
        >
          <Code2 size={16} />
          Streams API
        </Link>
      </div>
      <form
        className="slug-form"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.target).get("slug").trim();
          if (/^[a-z0-9][a-z0-9-]{0,159}$/.test(value))
            router.push(`/bongo/watch/${encodeURIComponent(value)}`);
        }}
      >
        <label htmlFor="stream-slug">Canonical title slug</label>
        <input
          id="stream-slug"
          name="slug"
          defaultValue={slug}
          key={slug}
          pattern="[a-z0-9][a-z0-9-]{0,159}"
          maxLength={160}
          required
        />
        <button className="secondary-button">Look up streams</button>
      </form>
      <p className="notice">
        Title-based slugs from the category list are candidates, not confirmed
        mappings. Use the provider’s exact slug if a lookup fails. Playback is
        not verified. External player iframes are not sandboxed and may open
        ads, popups or redirects.
      </p>
      {error ? (
        <div className="empty" role="alert">
          <h2>Unable to load this title.</h2>
          <p>{error}</p>
          <button
            className="secondary-button"
            onClick={() => setRetry(retry + 1)}
          >
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className="empty" aria-live="polite">
          <LoaderCircle className="spin" size={30} />
          <p>Authenticating and loading title streams…</p>
        </div>
      ) : (
        <>
          <div className="player-wrap bongo-player">
            {selected ? (
              selected.kind === "embed" ? (
                <iframe
                  src={selected.url}
                  title={`${data.title} player`}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  referrerPolicy="no-referrer"
                  allowFullScreen
                />
              ) : (
                <VideoPlayer url={selected.url} />
              )
            ) : (
              <div className="player-start">
                <Play size={40} />
                <h2>
                  {data.count
                    ? "Choose a source below"
                    : "No recognized playable links"}
                </h2>
                <p>
                  {data.count
                    ? "No external player loads until you select a source."
                    : "The provider returned JSON, but no recognized media links were found."}
                </p>
              </div>
            )}
          </div>
          <div className="stream-filters">
            {seasons.length > 0 && (
              <label>
                Season
                <select
                  aria-label="Bongo season"
                  value={season}
                  onChange={(e) => {
                    setSeason(e.target.value);
                    setEpisode("all");
                  }}
                >
                  <option value="all">All seasons</option>
                  {seasons.map((n) => (
                    <option key={n} value={String(n)}>
                      Season {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {episodes.length > 0 && (
              <label>
                Episode
                <select
                  aria-label="Bongo episode"
                  value={episode}
                  onChange={(e) => setEpisode(e.target.value)}
                >
                  <option value="all">All episodes</option>
                  {episodes.map((n) => (
                    <option key={n} value={String(n)}>
                      Episode {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>{shown.length} source links · not playback-verified</p>
          </div>
          <div className="bongo-sources">
            {shown.map((link) => (
              <article key={link.id}>
                <div>
                  <strong>{link.label}</strong>
                  <p>
                    {[
                      link.season !== null ? `Season ${link.season}` : "",
                      link.episode !== null ? `Episode ${link.episode}` : "",
                      link.kind,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {playable(link) && (
                  <button
                    className="primary-button"
                    onClick={() => {
                      setSelected(link);
                      document
                        .querySelector(".bongo-player")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    <Play size={14} />
                    Play
                  </button>
                )}
                <a
                  className="secondary-button"
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} />
                  {playable(link) ? "Open" : "Open link"}
                </a>
              </article>
            ))}
          </div>
          {!shown.length && (
            <p className="muted">
              No source links match this selection. The API response preserves
              the provider structure for inspection without exposing the
              authentication token.
            </p>
          )}
        </>
      )}
      <div className="bongo-footer">
        <span>Authentication tokens stay on the server.</span>
        <Link href="/docs">API documentation ↗</Link>
      </div>
    </main>
  );
}
