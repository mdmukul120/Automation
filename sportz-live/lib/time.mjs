const BN_MONTHS = ['জানু', 'ফেব', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ', 'অক্টো', 'নভে', 'ডিসে'];

const BD_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const BD_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
});

/** 2026-12-10T14:00:00Z -> { day: 10, month: 11, time: "8:00 PM" } in Bangladesh time */
export function bdParts(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const day = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric' }).format(date));
  const month = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', month: 'numeric' }).format(date)) - 1;
  return { day, month, time: BD_TIME.format(date) };
}

export function formatKickoff(iso) {
  const parts = bdParts(iso);
  if (!parts) return 'সময় নির্ধারিত হয়নি';
  return `${parts.day} ${BN_MONTHS[parts.month]}, ${parts.time}`;
}

export function formatClock(iso) {
  const parts = bdParts(iso);
  return parts ? parts.time : '';
}

function bnNumber(value) {
  return String(value).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

export function humanGap(ms) {
  const abs = Math.abs(ms);
  const minutes = Math.round(abs / 60000);
  if (minutes < 1) return 'কয়েক সেকেন্ড';
  if (minutes < 60) return `${bnNumber(minutes)} মিনিট`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${bnNumber(hours)} ঘণ্টা ${bnNumber(rest)} মিনিট` : `${bnNumber(hours)} ঘণ্টা`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${bnNumber(days)} দিন ${bnNumber(restHours)} ঘণ্টা` : `${bnNumber(days)} দিন`;
}

/** Relative label for the card footer. `now` may be null during SSR. */
export function relativeLabel(match, now) {
  if (!match?.startTime) return 'সময় নির্ধারিত হয়নি';
  const start = Date.parse(match.startTime);
  if (Number.isNaN(start)) return 'সময় নির্ধারিত হয়নি';
  if (now == null) return match.status === 'live' ? 'লাইভ' : match.status === 'finished' ? 'সমাপ্ত' : formatKickoff(match.startTime);
  if (match.status === 'finished') return 'সমাপ্ত';
  if (match.status === 'live') {
    return start > now ? 'শুরু হচ্ছে' : `${humanGap(now - start)} ধরে চলছে`;
  }
  const diff = start - now;
  return diff > 0 ? `${humanGap(diff)} পরে` : 'শুরু হচ্ছে';
}
