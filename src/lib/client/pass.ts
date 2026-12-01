/** The Unlimited pass on this device (a signed token from the server, checked on every question). */
import { useEffect, useState } from 'react';

const KEY = 'gridlion:pass';
export interface StoredPass { token: string; expires: number }

export function loadPass(): StoredPass | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredPass | null;
    return p && typeof p.token === 'string' && p.expires > Date.now() ? p : null;
  } catch { return null; }
}
export function savePass(p: StoredPass | null) {
  try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

export function usePass(): [StoredPass | null, (p: StoredPass | null) => void, boolean] {
  const [pass, setPass] = useState<StoredPass | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setPass(loadPass()); setReady(true); }, []);
  return [pass, (p) => { savePass(p); setPass(p); }, ready];
}

export const fmtUntil = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
