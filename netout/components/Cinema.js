"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import VideoPlayer from "./VideoPlayer";
import { useRouter } from "next/navigation";
import {
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Play,
  Plus,
  Check,
  X,
  ArrowUpRight,
  Info,
  Code2,
  Globe2,
  Film,
  Bookmark,
  User,
  Share2,
  ExternalLink,
  LoaderCircle,
} from "lucide-react";

const imageBase = "https://image.tmdb.org/t/p/";
const featureCopy = {
  title: "Iron Man",
  eyebrow: "THE MARVEL UNIVERSE",
  line: "Heroes aren’t born. They’re built.",
  description:
    "An ingenious inventor. An extraordinary suit. A new kind of hero. Enter the world of Tony Stark, where the impossible is just the beginning.",
};
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function Poster({ item, onOpen, rank, wide = false }) {
  const [broken, setBroken] = useState(false);
  return (
    <button
      className={`poster ${wide ? "wide" : ""}`}
      onClick={() => onOpen(item)}
      aria-label={`View ${item.title}`}
    >
      <div className="poster-art">
        {!broken && (item.poster || item.backdrop) && (
          <img
            loading="lazy"
            src={
              wide ? item.backdrop || item.poster : item.poster || item.backdrop
            }
            alt={item.title}
            onError={() => setBroken(true)}
          />
        )}
        <span className="poster-fallback">{item.title}</span>
        <span className="poster-tag">
          {item.type === "tv" ? "SERIES" : "FILM"}
        </span>
        <span className="poster-hover">
          <Play size={22} fill="currentColor" />
        </span>
        {rank && <span className="rank">{String(rank).padStart(2, "0")}</span>}
      </div>
      <div className="poster-caption">
        <strong>{item.title.replace(/\s*\(\d{4}\)$/, "")}</strong>
        <span>
          {item.year || "Discover"} <i />{" "}
          {item.type === "tv" ? "TV show" : "Movie"}
        </span>
      </div>
    </button>
  );
}
function Row({
  title,
  kicker,
  items,
  onOpen,
  onAll,
  ranked = false,
  wide = false,
}) {
  const row = useRef();
  if (!items.length) return null;
  return (
    <section className="collection">
      <div className="section-heading">
        <div>
          {kicker && <p className="eyebrow">{kicker}</p>}
          <h2>
            {title}
            <span className="red-dot">.</span>
          </h2>
        </div>
        <div className="row-actions">
          {onAll && (
            <button className="text-button" onClick={onAll}>
              View all <ArrowUpRight size={14} />
            </button>
          )}
          <button
            className="circle"
            aria-label={`Previous ${title}`}
            onClick={() =>
              row.current.scrollBy({ left: -650, behavior: "smooth" })
            }
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="circle"
            aria-label={`Next ${title}`}
            onClick={() =>
              row.current.scrollBy({ left: 650, behavior: "smooth" })
            }
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div ref={row} className={`poster-row ${wide ? "wide-row" : ""}`}>
        {items.slice(0, 20).map((item, i) => (
          <Poster
            key={item.key}
            item={item}
            onOpen={onOpen}
            rank={ranked ? i + 1 : null}
            wide={wide}
          />
        ))}
      </div>
    </section>
  );
}
export default function Cinema({
  catalog,
  route,
  initialSeason = 1,
  initialEpisode = 1,
}) {
  const router = useRouter();
  const initialType =
    route[0] === "movies" ? "movie" : route[0] === "shows" ? "tv" : "";
  const [tab, setTab] = useState(
    route[0] === "anime"
      ? "anime"
      : route[0] === "new"
        ? "latest"
        : route[0] === "my-list"
          ? "list"
          : initialType || "home",
  );
  const [q, setQ] = useState(""),
    [search, setSearch] = useState(false),
    [section, setSection] = useState(""),
    [sort, setSort] = useState("featured"),
    [limit, setLimit] = useState(30);
  const [profile, setProfile] = useState("Person 1"),
    [profiles, setProfiles] = useState(["Person 1", "Person 2", "Person 3"]),
    [profileOpen, setProfileOpen] = useState(false),
    [menu, setMenu] = useState(false),
    [list, setList] = useState([]),
    [history, setHistory] = useState([]),
    [toast, setToast] = useState("");
  const [selected, setSelected] = useState(null),
    [detail, setDetail] = useState(null),
    [busy, setBusy] = useState(false),
    [playing, setPlaying] = useState(route[0] === "watch"),
    [streams, setStreams] = useState(null),
    [server, setServer] = useState(-1),
    [season, setSeason] = useState(initialSeason),
    [episode, setEpisode] = useState(initialEpisode),
    [episodes, setEpisodes] = useState(null),
    [episodeError, setEpisodeError] = useState(""),
    [streamError, setStreamError] = useState("");
  const closeRef = useRef(null);
  const all = useMemo(() => {
    const map = new Map();
    for (const s of catalog.sections)
      for (const i of s.items) if (!map.has(i.key)) map.set(i.key, i);
    return [...map.values()];
  }, [catalog]);
  const hero = all.find((x) => x.key === "movie-1726") || all[0];
  const notify = (text) => {
    setToast(text);
    setTimeout(() => setToast(""), 3000);
  };
  useEffect(() => {
    setProfiles(read("netout-profiles", ["Person 1", "Person 2", "Person 3"]));
    const p = read("netout-profile", "Person 1");
    setProfile(p);
    setList(read(`netout-list-${p}`, []));
    setHistory(read(`netout-history-${p}`, []));
  }, []);
  useEffect(() => {
    const r = route[0];
    if (r === "title" || r === "watch") {
      if (!["movie", "tv"].includes(route[1]) || !/^\d+$/.test(route[2] || ""))
        return;
      const item = all.find((x) => x.key === `${route[1]}-${route[2]}`) || {
        id: route[2],
        type: route[1],
        key: `${route[1]}-${route[2]}`,
        title: "Discover this title",
      };
      setSelected(item);
      setPlaying(r === "watch");
    } else {
      setSelected(null);
      setPlaying(false);
      setTab(
        r === "movies"
          ? "movie"
          : r === "shows"
            ? "tv"
            : r === "anime"
              ? "anime"
              : r === "new"
                ? "latest"
                : r === "my-list"
                  ? "list"
                  : "home",
      );
    }
  }, [route.join("/"), all]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    setBusy(true);
    setDetail(null);
    setSeason(initialSeason);
    setEpisode(initialEpisode);
    setEpisodes(null);
    fetch(`/api/v1/titles/${selected.type}/${selected.id}`)
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => active && setDetail(d))
      .catch(
        () =>
          active &&
          setDetail({
            ...selected,
            notice: "Extended metadata is temporarily unavailable.",
          }),
      )
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [selected?.key]);
  useEffect(() => {
    if (!selected || !playing) return;
    let active = true;
    setStreams(null);
    setServer(-1);
    setStreamError("");
    fetch(
      `/api/v1/streams/${selected.type}/${selected.id}?season=${season}&episode=${episode}`,
    )
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => active && setStreams(d))
      .catch(
        () =>
          active &&
          setStreamError(
            "Could not load player links. Please try again later.",
          ),
      );
    return () => {
      active = false;
    };
  }, [selected?.key, playing, season, episode]);
  useEffect(() => {
    if (!selected || selected.type !== "tv") return;
    let active = true;
    setEpisodes(null);
    setEpisodeError("");
    fetch(`/api/v1/titles/tv/${selected.id}/seasons/${season}`)
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => active && setEpisodes(d.episodes || []))
      .catch(
        () =>
          active &&
          setEpisodeError(
            "Episode information is unavailable. You can select a season and episode manually.",
          ),
      );
    return () => {
      active = false;
    };
  }, [selected?.key, season]);
  useEffect(() => {
    if (!selected && !profileOpen) return;
    const previous = document.activeElement;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function key(e) {
      if (e.key === "Escape") {
        if (profileOpen) setProfileOpen(false);
        else router.push("/");
      }
      if (e.key === "Tab") {
        const dialog = document.querySelector('[role="dialog"]');
        const els = dialog?.querySelectorAll(
          "button,a,input,select,iframe,video",
        );
        if (!els?.length) return;
        const first = els[0],
          last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [!!selected, profileOpen]);
  function navigate(value) {
    setQ("");
    setSection("");
    setLimit(30);
    router.push(value);
    setMenu(false);
  }
  function open(item) {
    setMenu(false);
    router.push(`/title/${item.type}/${item.id}`, { scroll: false });
  }
  function toggle(item) {
    const next = list.includes(item.key)
      ? list.filter((x) => x !== item.key)
      : [item.key, ...list];
    setList(next);
    save(`netout-list-${profile}`, next);
    notify(
      next.includes(item.key) ? "Added to My List" : "Removed from My List",
    );
  }
  function watch(item, episodeNumber = episode) {
    const next = [item.key, ...history.filter((x) => x !== item.key)].slice(
      0,
      30,
    );
    setHistory(next);
    save(`netout-history-${profile}`, next);
    router.push(
      `/watch/${item.type}/${item.id}${item.type === "tv" ? `?season=${season}&episode=${episodeNumber}` : ""}`,
      { scroll: false },
    );
  }
  function choose(p) {
    setProfile(p);
    save("netout-profile", p);
    setList(read(`netout-list-${p}`, []));
    setHistory(read(`netout-history-${p}`, []));
    setProfileOpen(false);
  }
  function pickSection(slug) {
    navigate("/");
    setSection(slug);
    setTimeout(
      () =>
        document
          .getElementById("browse")
          ?.scrollIntoView({ behavior: "smooth" }),
      30,
    );
  }
  let filtered = all.filter(
    (i) =>
      (!q || i.title.toLowerCase().includes(q.toLowerCase())) &&
      (!section ||
        catalog.sections
          .find((s) => s.slug === section)
          ?.items.some((x) => x.key === i.key)) &&
      (!["movie", "tv"].includes(tab) || i.type === tab) &&
      (!["anime", "latest"].includes(tab) ||
        catalog.sections
          .find((s) => s.slug === tab)
          ?.items.some((x) => x.key === i.key)) &&
      (tab !== "list" || list.includes(i.key)),
  );
  if (sort === "title") filtered.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "year") filtered.sort((a, b) => Number(b.year) - Number(a.year));
  const isBrowse = !!q || !!section || tab !== "home";
  const current = detail || selected;
  const title = current?.title || current?.name || selected?.title;
  const backdrop = current?.backdrop_path
    ? imageBase + "w1280" + current.backdrop_path
    : current?.backdrop;
  return (
    <>
      <header className="header">
        <Link
          href="/"
          className="brand"
          onClick={() => {
            setQ("");
            setSection("");
          }}
        >
          NETOUT
          <span />
        </Link>
        <nav aria-label="Main navigation">
          {[
            ["/", "Home", "home"],
            ["/movies", "Movies", "movie"],
            ["/shows", "TV Shows", "tv"],
            ["/anime", "Anime", "anime"],
            ["/new", "New & Hot", "latest"],
          ].map(([url, label, t]) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => navigate(url)}
            >
              {label}
              {t === "latest" && <span className="tiny-dot" />}
            </button>
          ))}
        </nav>
        <div className="header-right">
          <button
            className="icon-button"
            aria-label="Search titles"
            onClick={() => setSearch(!search)}
          >
            <Search size={21} />
          </button>
          <button className="my-list-nav" onClick={() => navigate("/my-list")}>
            <Bookmark size={17} /> My List
          </button>
          <div className="profile-wrap">
            <button
              className="profile-button"
              onClick={() => setMenu(!menu)}
              aria-expanded={menu}
              aria-label="Profile menu"
            >
              <span className="avatar">{profile.slice(0, 1)}</span>
              <ChevronDown size={13} />
            </button>
            {menu && (
              <div className="profile-menu">
                <small>WATCHING AS</small>
                <strong>{profile}</strong>
                <button
                  onClick={() => {
                    setMenu(false);
                    setProfileOpen(true);
                  }}
                >
                  <User size={16} /> Switch profile
                </button>
                <button onClick={() => navigate("/my-list")}>
                  <Bookmark size={16} /> My List
                </button>
                <Link href="/docs">
                  <Code2 size={16} /> Developer API
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
      {search && (
        <div className="search-bar">
          <Search size={21} />
          <input
            autoFocus
            aria-label="Search movies and shows"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(30);
            }}
            placeholder="Search movies, shows, anime, and more…"
          />
          <kbd>ESC</kbd>
          <button
            aria-label="Close search"
            onClick={() => {
              setSearch(false);
              setQ("");
            }}
          >
            <X size={19} />
          </button>
        </div>
      )}
      <main>
        {!isBrowse && (
          <>
            <section
              className="hero"
              style={{
                backgroundImage: `url("${hero.backdrop || hero.poster}")`,
              }}
            >
              <div className="hero-grain" />
              <div className="hero-content">
                <div className="feature-label">
                  <span /> THE SPOTLIGHT <i /> {featureCopy.eyebrow}
                </div>
                <h1>
                  IRON<span>MAN</span>
                </h1>
                <div className="hero-meta">
                  <span className="match">A MARVEL CLASSIC</span>
                  <span>2008</span>
                  <span className="rating">PG-13</span>
                  <span>2h 6m</span>
                  <span className="quality">HD</span>
                </div>
                <h3>{featureCopy.line}</h3>
                <p>{featureCopy.description}</p>
                <div className="hero-buttons">
                  <button
                    className="primary-button"
                    onClick={() => watch(hero)}
                  >
                    <Play size={19} fill="currentColor" /> Watch now
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => open(hero)}
                  >
                    <Info size={19} /> More info
                  </button>
                  <button
                    className="add-button"
                    aria-label="Add Iron Man to My List"
                    onClick={() => toggle(hero)}
                  >
                    {list.includes(hero.key) ? (
                      <Check size={22} />
                    ) : (
                      <Plus size={22} />
                    )}
                  </button>
                </div>
              </div>
              <div className="hero-bottom">
                <span>
                  <span className="live-dot" /> A WORLD WORTH WATCHING
                </span>
                <div className="hero-pagination">
                  <b>01</b>
                  <span />
                  <em>03</em>
                </div>
                <button onClick={() => pickSection("marvel")}>
                  Explore the universe <ArrowUpRight size={16} />
                </button>
              </div>
            </section>
            <div className="discovery-strip">
              <span>
                <Globe2 size={15} /> Stories without borders.
              </span>
              <p>Hollywood. Bollywood. Anime. And everything in between.</p>
              <span className="strip-right">
                FIND YOUR NEXT OBSESSION <ArrowUpRight size={15} />
              </span>
            </div>
          </>
        )}
        <div className="content" id="browse">
          {isBrowse ? (
            <>
              <div className="browse-heading">
                <p className="eyebrow">YOUR NEXT GREAT WATCH</p>
                <h1>
                  {q
                    ? `Results for “${q}”`
                    : section
                      ? catalog.sections.find((s) => s.slug === section)?.title
                      : tab === "list"
                        ? "My List"
                        : tab === "movie"
                          ? "Movies"
                          : tab === "tv"
                            ? "TV Shows"
                            : tab === "anime"
                              ? "Anime"
                              : "New & hot"}
                  <span className="red-dot">.</span>
                </h1>
                <p>
                  {filtered.length} titles to discover
                  {tab === "list"
                    ? " · Saved on this device for " + profile
                    : ""}
                </p>
              </div>
              <div className="filter-bar">
                <select
                  aria-label="Filter collection"
                  value={section}
                  onChange={(e) => {
                    setSection(e.target.value);
                    setLimit(30);
                  }}
                >
                  <option value="">All collections</option>
                  {catalog.sections.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort titles"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="featured">Featured first</option>
                  <option value="title">Title A–Z</option>
                  <option value="year">Newest year</option>
                </select>
                <span>
                  {Math.min(limit, filtered.length)} of {filtered.length} titles
                </span>
              </div>
              <div className="poster-grid">
                {filtered.slice(0, limit).map((i) => (
                  <Poster key={i.key} item={i} onOpen={open} />
                ))}
              </div>
              {!filtered.length && (
                <div className="empty">
                  <Film size={35} />
                  <h2>
                    {tab === "list"
                      ? "Your story starts here."
                      : "Nothing here just yet."}
                  </h2>
                  <p>
                    {tab === "list"
                      ? "Tap + on a title to save it for later."
                      : "Try another search or collection."}
                  </p>
                  <button
                    className="secondary-button"
                    onClick={() => navigate("/")}
                  >
                    Explore NetOut
                  </button>
                </div>
              )}
              {limit < filtered.length && (
                <button
                  className="load-more secondary-button"
                  onClick={() => setLimit(limit + 30)}
                >
                  Discover more <ChevronDown size={16} />
                </button>
              )}
            </>
          ) : (
            <>
              {history.length > 0 && (
                <Row
                  title="Recently watched"
                  kicker="PICK UP WHERE YOU LEFT OFF"
                  items={history
                    .map((k) => all.find((i) => i.key === k))
                    .filter(Boolean)}
                  onOpen={open}
                  wide
                />
              )}
              <Row
                title="Fresh off the screen"
                kicker="THE LATEST DROP"
                items={catalog.sections.find((s) => s.slug === "latest").items}
                onOpen={open}
                onAll={() => navigate("/new")}
                ranked
                wide
              />
              <section className="bongo-banner">
                <div>
                  <p className="eyebrow">NEW COLLECTION · HAMYRA MLBD</p>
                  <h2>
                    A little closer to home<span className="red-dot">.</span>
                  </h2>
                  <p>Explore the Bongo movie and series collection.</p>
                </div>
                <Link className="secondary-button" href="/bongo">
                  Explore Bongo <ArrowUpRight size={17} />
                </Link>
              </section>
              <div className="collection-tabs">
                <span>Made for your mood</span>
                <div>
                  {[
                    ["", "For you"],
                    ["hollywood", "Hollywood"],
                    ["bollywood", "Bollywood"],
                    ["korean", "K-drama"],
                    ["anime", "Anime"],
                    ["south", "South Indian"],
                  ].map(([slug, label]) => (
                    <button
                      key={slug}
                      className={!slug ? "selected" : ""}
                      onClick={() => slug && pickSection(slug)}
                    >
                      {label}
                    </button>
                  ))}
                  <Link className="bongo-tab" href="/bongo">
                    Bongo ↗
                  </Link>
                </div>
              </div>
              {catalog.sections
                .filter((s) =>
                  ["hollywood", "bollywood", "korean"].includes(s.slug),
                )
                .map((s) => (
                  <Row
                    key={s.slug}
                    title={s.title}
                    items={s.items}
                    onOpen={open}
                    onAll={() => pickSection(s.slug)}
                  />
                ))}
              <section className="editorial">
                <div>
                  <p className="eyebrow">
                    ONE UNIVERSE. ENDLESS POSSIBILITIES.
                  </p>
                  <h2>
                    Some stories are
                    <br />
                    bigger than the screen.
                  </h2>
                  <p>Discover the extraordinary world of Marvel.</p>
                  <button
                    className="secondary-button"
                    onClick={() => pickSection("marvel")}
                  >
                    Enter the universe <ArrowUpRight size={17} />
                  </button>
                </div>
                <div className="editorial-posters">
                  {catalog.sections
                    .find((s) => s.slug === "marvel")
                    .items.slice(0, 3)
                    .map((i) => (
                      <img
                        key={i.key}
                        src={i.poster}
                        alt={i.title}
                        loading="lazy"
                      />
                    ))}
                </div>
              </section>
              {catalog.sections
                .filter(
                  (s) =>
                    ![
                      "hollywood",
                      "bollywood",
                      "korean",
                      "latest",
                      "marvel",
                    ].includes(s.slug),
                )
                .map((s) => (
                  <Row
                    key={s.slug}
                    title={s.title}
                    items={s.items}
                    onOpen={open}
                    onAll={() => pickSection(s.slug)}
                  />
                ))}
              <section className="api-banner">
                <span className="code-icon">
                  <Code2 size={28} />
                </span>
                <div>
                  <p className="eyebrow">BUILT TO CONNECT</p>
                  <h3>Your next project. Our entire catalog.</h3>
                  <p>
                    A simple, open JSON API. Every collection, one connection.
                  </p>
                </div>
                <Link href="/docs" className="secondary-button">
                  Explore the API <ArrowUpRight size={17} />
                </Link>
              </section>
            </>
          )}
        </div>
      </main>
      <footer>
        <div className="footer-top">
          <div>
            <Link href="/" className="brand">
              NETOUT
              <span />
            </Link>
            <p>A world worth watching.</p>
          </div>
          <div>
            <span>EXPLORE</span>
            <button onClick={() => navigate("/movies")}>Movies</button>
            <button onClick={() => navigate("/shows")}>TV Shows</button>
            <button onClick={() => navigate("/anime")}>Anime</button>
          </div>
          <div>
            <span>YOUR SPACE</span>
            <button onClick={() => navigate("/my-list")}>My List</button>
            <button onClick={() => setProfileOpen(true)}>Profiles</button>
            <Link href="/docs">Developer API ↗</Link>
          </div>
          <div className="footer-note">
            <Globe2 size={18} />
            <p>
              Great stories.
              <br />
              No boundaries.
            </p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} NetOut. Made for the love of stories.
          </span>
          <span>
            Independent rebuild · Third-party media is not hosted here.
          </span>
        </div>
      </footer>
      {selected && (
        <div className="modal-shade" onClick={() => router.push("/")}>
          <section
            className={`detail-modal ${playing ? "watch-modal" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={closeRef}
              className="modal-close"
              aria-label="Close title"
              onClick={() => router.push("/")}
            >
              <X size={22} />
            </button>
            {playing ? (
              <div className="player-wrap">
                {server >= 0 && streams?.sources[server] ? (
                  streams.sources[server].kind === "video" ? (
                    <VideoPlayer
                      key={streams.sources[server].url}
                      url={streams.sources[server].url}
                    />
                  ) : (
                    <iframe
                      key={streams.sources[server].url}
                      src={streams.sources[server].url}
                      title={`${title} player`}
                      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                      referrerPolicy="no-referrer"
                      allowFullScreen
                    />
                  )
                ) : (
                  <div
                    className="player-start"
                    style={{
                      backgroundImage: `linear-gradient(#0008,#000d),url("${backdrop || ""}")`,
                    }}
                  >
                    <Play size={45} />
                    <h2>{title}</h2>
                    <p>
                      {streams
                        ? "Choose a server below to open the player."
                        : streamError || "Loading player links…"}
                    </p>
                    <small>
                      External players may contain ads. Playback is not
                      guaranteed.
                    </small>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="detail-hero"
                style={{
                  backgroundImage: `linear-gradient(0deg,#151519,transparent),url("${backdrop || ""}")`,
                }}
              >
                <span className="feature-label">
                  {selected.type === "tv" ? "NETOUT SERIES" : "NETOUT CINEMA"}
                </span>
                <h2>{title}</h2>
              </div>
            )}
            <div className="detail-body">
              {busy && (
                <p className="muted">
                  <LoaderCircle className="spin" size={15} /> Loading title
                  information…
                </p>
              )}
              {playing && (
                <>
                  <h2>{title}</h2>
                  <div className="servers">
                    {streams?.sources.map((s, i) => (
                      <button
                        key={s.name}
                        className={server === i ? "selected" : ""}
                        onClick={() => setServer(i)}
                      >
                        <Play size={13} />
                        {s.name}
                      </button>
                    ))}
                  </div>
                  <p className="notice">
                    Unverified third-party players. Only watch content you have
                    permission to access. If a player does not load, try another
                    server.
                    {server >= 0 && (
                      <a
                        href={streams.sources[server].url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {" "}
                        Open externally <ExternalLink size={12} />
                      </a>
                    )}
                  </p>
                </>
              )}
              <div className="detail-actions">
                {!playing && (
                  <button
                    className="primary-button"
                    onClick={() => watch(selected)}
                  >
                    <Play size={17} fill="currentColor" /> Watch now
                  </button>
                )}
                <button
                  className="secondary-button"
                  onClick={() => toggle(selected)}
                >
                  {list.includes(selected.key) ? (
                    <Check size={17} />
                  ) : (
                    <Plus size={17} />
                  )}{" "}
                  {list.includes(selected.key) ? "In My List" : "My List"}
                </button>
                <button
                  className="circle"
                  aria-label="Copy title link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `${location.origin}/title/${selected.type}/${selected.id}`,
                      );
                      notify("Title link copied");
                    } catch {
                      notify("Copy the link from your address bar");
                    }
                  }}
                >
                  <Share2 size={17} />
                </button>
              </div>
              <div className="detail-meta">
                <span>
                  {current?.release_date?.slice(0, 4) ||
                    current?.first_air_date?.slice(0, 4) ||
                    current?.year}
                </span>
                {current?.vote_average > 0 && (
                  <span className="match">
                    ★ {current.vote_average.toFixed(1)}
                  </span>
                )}
                <span className="quality">HD</span>
                <span>{selected.type === "tv" ? "TV series" : "Movie"}</span>
                {current?.runtime > 0 && <span>{current.runtime} min</span>}
              </div>
              <p className="overview">
                {current?.overview ||
                  current?.notice ||
                  "Explore this title from the " +
                    (catalog.sections.find((s) => s.slug === selected.section)
                      ?.title || "NetOut") +
                    " collection."}
              </p>
              {current?.genres && (
                <p className="muted">
                  Genres: {current.genres.map((g) => g.name).join(" · ")}
                </p>
              )}
              {current?.credits?.cast?.length > 0 && (
                <p className="muted">
                  Cast:{" "}
                  {current.credits.cast
                    .slice(0, 5)
                    .map((c) => c.name)
                    .join(", ")}
                </p>
              )}
              {selected.type === "tv" && (
                <div className="episode-section">
                  <h3>Episodes</h3>
                  <div className="episode-selectors">
                    <label>
                      Season{" "}
                      <input
                        aria-label="Season number"
                        type="number"
                        min="1"
                        max="1000"
                        value={season}
                        onChange={(e) => {
                          setSeason(
                            Math.max(
                              1,
                              Math.min(1000, Number(e.target.value) || 1),
                            ),
                          );
                          setEpisode(1);
                        }}
                      />
                    </label>
                    <label>
                      Episode{" "}
                      <input
                        aria-label="Episode number"
                        type="number"
                        min="1"
                        max="10000"
                        value={episode}
                        onChange={(e) =>
                          setEpisode(
                            Math.max(
                              1,
                              Math.min(10000, Number(e.target.value) || 1),
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      className="secondary-button"
                      onClick={() => watch(selected)}
                    >
                      <Play size={15} /> Play episode
                    </button>
                  </div>
                  {episodeError && <p className="notice">{episodeError}</p>}
                  {episodes?.map((ep) => (
                    <button
                      className="episode"
                      key={ep.id}
                      onClick={() => {
                        setEpisode(ep.episode_number);
                        watch(selected, ep.episode_number);
                      }}
                    >
                      <span>{ep.episode_number}</span>
                      {ep.still_path && (
                        <img src={imageBase + "w300" + ep.still_path} alt="" />
                      )}
                      <div>
                        <strong>{ep.name}</strong>
                        <p>{ep.overview}</p>
                      </div>
                      <Play size={18} />
                    </button>
                  ))}
                </div>
              )}
              {current?.videos?.results?.filter((v) => v.site === "YouTube")
                .length > 0 && (
                <div className="trailers">
                  <h3>Trailers & extras</h3>
                  {current.videos.results
                    .filter(
                      (v) => v.site === "YouTube" && /^[\w-]+$/.test(v.key),
                    )
                    .slice(0, 3)
                    .map((v) => (
                      <a
                        key={v.key}
                        href={`https://www.youtube.com/watch?v=${v.key}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Play size={15} />
                        {v.name}
                        <ArrowUpRight size={14} />
                      </a>
                    ))}
                </div>
              )}
              <Link
                className="api-link"
                href={`/api/v1/links/${selected.type}/${selected.id}`}
                target="_blank"
              >
                <Code2 size={14} /> View this title’s API response{" "}
                <ArrowUpRight size={13} />
              </Link>
            </div>
          </section>
        </div>
      )}
      {profileOpen && (
        <div className="modal-shade">
          <section
            className="profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Choose a profile"
          >
            <button
              ref={closeRef}
              className="modal-close"
              aria-label="Close profiles"
              onClick={() => setProfileOpen(false)}
            >
              <X size={21} />
            </button>
            <Link href="/" className="brand">
              NETOUT
              <span />
            </Link>
            <h2>Who’s watching?</h2>
            <p>A little space for your kind of stories.</p>
            <div className="profile-options">
              {profiles.map((p, i) => (
                <button key={p} onClick={() => choose(p)}>
                  <span className={`big-avatar avatar-${i % 4}`}>{p[0]}</span>
                  <strong>{p}</strong>
                  {p === profile && <small>Current profile</small>}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = new FormData(e.target)
                  .get("name")
                  .trim()
                  .slice(0, 24);
                if (value && !profiles.includes(value) && profiles.length < 5) {
                  const next = [...profiles, value];
                  setProfiles(next);
                  save("netout-profiles", next);
                  e.target.reset();
                }
              }}
            >
              <input
                name="name"
                aria-label="New profile name"
                placeholder="New profile name"
                maxLength={24}
                required
              />
              <button
                className="secondary-button"
                disabled={profiles.length >= 5}
              >
                <Plus size={16} /> Add profile
              </button>
            </form>
            <small>
              Profiles and lists are saved in this browser. Up to 5 profiles.
            </small>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
    </>
  );
}
