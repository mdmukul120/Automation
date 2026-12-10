'use client';

import { useState } from 'react';

function initials(name) {
  const parts = String(name || '?')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Every logo goes through /api/img so a dead/blocked upstream becomes a tidy
 * initials badge instead of a broken-image icon (the old page's blank logos).
 */
export default function TeamLogo({ src, name, size }) {
  const [failed, setFailed] = useState(false);
  const style = size ? { width: size, height: size } : undefined;

  if (!src || failed) {
    return (
      <span
        className="team-logo"
        style={{ ...style, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 16, color: '#d6d9e1' }}
        aria-hidden
      >
        {initials(name)}
      </span>
    );
  }

  return (
    <img
      className="team-logo"
      style={style}
      src={`/api/img?url=${encodeURIComponent(src)}&label=${encodeURIComponent(name || '')}`}
      alt={name ? `${name} logo` : ''}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
