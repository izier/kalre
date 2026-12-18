import type { GrowthSource } from '../../../backend/src/types/growthPilot';

const visitKey = 'kalre-growth-visit-v1';
const maxAge = 30 * 86_400_000;
type Visit = { id: string; ref: GrowthSource; created: number };

export function getGrowthVisit(): Visit | null {
  try {
    const visit = JSON.parse(localStorage.getItem(visitKey) ?? 'null') as Visit | null;
    return visit && typeof visit.created === 'number' && Date.now() - visit.created < maxAge &&
      /^[0-9a-f-]{36}$/i.test(visit.id) ? visit : null;
  } catch { return null; }
}

export function ensureGrowthVisit(ref: GrowthSource) {
  try {
    const visit = getGrowthVisit() ?? { id: crypto.randomUUID(), ref, created: Date.now() };
    localStorage.setItem(visitKey, JSON.stringify(visit));
    return visit;
  } catch { return null; }
}

export function observeGrowthVisit(ref: GrowthSource) {
  const visit = ensureGrowthVisit(ref);
  if (!visit) return null;
  try {
    const recordedKey = `kalre-growth-recorded-${visit.id}`;
    if (!sessionStorage.getItem(recordedKey)) {
      void fetch('/api/growth/visits', {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: visit.id, ref: visit.ref })
      }).then((res) => { if (res.ok) sessionStorage.setItem(recordedKey, '1'); }).catch(() => {});
    }
  } catch {}
  return visit;
}
