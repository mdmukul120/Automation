import LoginForm from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'লগইন',
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const error = params?.error === '1';
  const bye = params?.bye === '1';
  const next = typeof params?.next === 'string' ? params.next : '/';

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px',
        background:
          'radial-gradient(circle at 20% 0%, rgba(232,61,132,.18), transparent 45%), radial-gradient(circle at 80% 100%, rgba(164,54,160,.22), transparent 45%), #000',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 20,
          padding: '30px 26px 26px',
          background: 'linear-gradient(165deg, #14141b, #0b0b10)',
          border: '1px solid rgba(255,255,255,.09)',
          boxShadow: '0 30px 70px rgba(0,0,0,.6)',
          borderTop: '3px solid #a436a0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <span className="brand-mark">SL</span>
          <div className="brand-text">
            <strong>SPORTZ LIVE</strong>
            <span>private access</span>
          </div>
        </div>

        <h1 style={{ fontSize: '1.3rem', margin: '0 0 8px' }}>পেজে ঢুকতে পাসওয়ার্ড দিন</h1>
        <p style={{ color: '#9ca0ad', fontSize: '.88rem', margin: '0 0 20px', lineHeight: 1.55 }}>
          এই পেজটি প্রাইভেট। পাসওয়ার্ড দিয়ে লগইন করলে ৩০ দিন পর্যন্ত সেশন থাকবে — কোনো বিজ্ঞাপন বা রিডাইরেক্ট নেই।
        </p>

        {bye ? (
          <div className="notice good" style={{ marginBottom: 14 }}>
            <span aria-hidden>✓</span>
            <span>লগআউট হয়েছে। আবার ঢুকতে পাসওয়ার্ড দিন।</span>
          </div>
        ) : null}

        {error ? (
          <div
            className="notice"
            style={{ marginBottom: 14, borderColor: 'rgba(255,45,85,.4)', background: 'rgba(255,45,85,.1)', color: '#ffc2cc' }}
          >
            <span aria-hidden>⚠️</span>
            <span>ভুল পাসওয়ার্ড — আবার চেষ্টা করুন।</span>
          </div>
        ) : null}

        <LoginForm next={next} />

        <p style={{ color: '#6f7383', fontSize: '.72rem', margin: '18px 0 0', lineHeight: 1.6 }}>
          লগইন ছাড়া কোনো ম্যাচ, সার্ভার বা API অ্যাক্সেস করা যাবে না। সেশন কুকি HttpOnly ও সাইন করা।
        </p>
      </div>
    </main>
  );
}
