"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Code2,
  Film,
  LoaderCircle,
} from "lucide-react";

function Card({ item }) {
  const [broken, setBroken] = useState(false);
  return (
    <article className="poster bongo-card">
      <div className="poster-art">
        {!broken && item.poster && (
          <img
            src={item.poster}
            alt={item.title}
            loading="lazy"
            onError={() => setBroken(true)}
          />
        )}
        <span className="poster-fallback">{item.title}</span>
        <span className="poster-tag">
          {item.type === "tv" ? "SERIES" : "FILM"}
        </span>
      </div>
      <div className="poster-caption">
        <strong title={item.title}>{item.title}</strong>
        <span>
          {item.year || "Year unknown"} <i /> {item.language || item.type_badge}
        </span>
      </div>
      <p className="bongo-quality">
        {[item.quality_badge, item.rating === null ? "" : `★ ${item.rating}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {item.quality_tag && <p className="bongo-edition">{item.quality_tag}</p>}
      {item.watch && (
        <Link className="secondary-button bongo-watch-link" href={item.watch}>
          Look up streams <ArrowUpRight size={13} />
        </Link>
      )}
    </article>
  );
}
export default function BongoGallery({ page }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    fetch(`/api/v1/bongo?page=${page}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw new Error(
            body.error?.message || "Unable to load this collection.",
          );
        return body;
      })
      .then(setData)
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [page, retry]);
  return (
    <main className="bongo-page">
      <header className="bongo-header">
        <Link className="brand" href="/">
          NETOUT
          <span />
        </Link>
        <Link className="secondary-button" href="/">
          <ArrowLeft size={15} />
          Back to browsing
        </Link>
      </header>
      <p className="eyebrow">BANGLA STORIES & MORE · HAMYRA MLBD</p>
      <div className="bongo-heading">
        <div>
          <h1>
            Bongo<span className="red-dot">.</span>
          </h1>
          <p>Movies, series, and a little closer to home.</p>
        </div>
        <Link
          className="secondary-button"
          href={`/api/v1/bongo?page=${page}`}
          target="_blank"
        >
          <Code2 size={16} />
          Collection API
          <ArrowUpRight size={14} />
        </Link>
      </div>
      <p className="notice">
        Browse the category, then look up streaming links using the title slug.
        Category IDs are not streaming slugs or TMDB IDs. Suggested title slugs
        are unverified; use the exact provider slug if needed. Tokens are
        handled only on the server.
      </p>
      <div aria-live="polite" aria-busy={!data && !error}>
        {error ? (
          <div className="empty" role="alert">
            <Film size={32} />
            <h2>The collection is unavailable.</h2>
            <p>{error}</p>
            <button
              className="secondary-button"
              onClick={() => setRetry(retry + 1)}
            >
              Try again
            </button>
            {page > 1 && (
              <Link className="secondary-button" href="/bongo?page=1">
                First page
              </Link>
            )}
          </div>
        ) : !data ? (
          <div className="empty">
            <LoaderCircle className="spin" size={30} />
            <p>Loading Bongo collection…</p>
          </div>
        ) : (
          <>
            <div className="filter-bar">
              <span className="bongo-page-count">
                Page {data.page} of {data.totalPages} · {data.count} titles on
                this page
              </span>
            </div>
            <div className="poster-grid">
              {data.results.map((item) => (
                <Card key={item.key} item={item} />
              ))}
            </div>
            {!data.results.length && (
              <div className="empty">
                <h2>No titles on this page.</h2>
              </div>
            )}
            <nav className="bongo-pagination" aria-label="Bongo pages">
              {page > 1 ? (
                <Link
                  className="secondary-button"
                  href={`/bongo?page=${page - 1}`}
                >
                  <ChevronLeft size={16} />
                  Previous
                </Link>
              ) : (
                <span />
              )}
              <span>
                Page {page} / {data.totalPages}
              </span>
              {data.hasNextPage ? (
                <Link
                  className="secondary-button"
                  href={`/bongo?page=${page + 1}`}
                >
                  Next
                  <ChevronRight size={16} />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          </>
        )}
      </div>
      <div className="bongo-footer">
        <span>Source: Hamyra · MLBD · Cached for 5 minutes</span>
        <Link href="/docs">API documentation ↗</Link>
      </div>
    </main>
  );
}
