'use client';

import { useState } from 'react';

export default function LoginForm({ next = '/' }) {
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <form action="/api/auth" method="post" onSubmit={() => setBusy(true)}>
      <input type="hidden" name="next" value={next} />

      <label
        htmlFor="password"
        style={{ display: 'block', fontSize: '.78rem', letterSpacing: '.8px', textTransform: 'uppercase', color: '#9ca0ad', marginBottom: 8 }}
      >
        পাসওয়ার্ড
      </label>

      <div style={{ position: 'relative', marginBottom: 14 }}>
        <input
          id="password"
          name="password"
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          autoFocus
          autoComplete="current-password"
          placeholder="পাসওয়ার্ড লিখুন"
          style={{
            width: '100%',
            padding: '13px 46px 13px 16px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,.12)',
            background: '#131319',
            color: '#fff',
            fontSize: '.95rem',
            outline: 'none',
          }}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান'}
          style={{
            position: 'absolute',
            right: 6,
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'transparent',
            border: 'none',
            color: '#9ca0ad',
            cursor: 'pointer',
            padding: '6px 10px',
            fontSize: '.8rem',
          }}
        >
          {show ? '👁 লুকান' : '👁 দেখান'}
        </button>
      </div>

      <button
        type="submit"
        disabled={busy || value.length === 0}
        style={{
          width: '100%',
          padding: '13px 18px',
          borderRadius: 12,
          border: 'none',
          color: '#fff',
          fontWeight: 800,
          letterSpacing: '.3px',
          fontSize: '.95rem',
          cursor: busy ? 'wait' : 'pointer',
          background: 'linear-gradient(135deg, #e83d84, #a436a0)',
          boxShadow: '0 14px 30px rgba(232,61,132,.32)',
          opacity: busy || value.length === 0 ? 0.7 : 1,
        }}
      >
        {busy ? 'যাচাই হচ্ছে…' : 'লগইন করুন'}
      </button>
    </form>
  );
}
