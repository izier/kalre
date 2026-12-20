import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, type AdminOverviewPayload, type MealCheckPilot } from '../api/client';
import { uiText, type Language } from '../i18n/translations';
import { countLabel } from '../i18n/labels';
import { accessSourceLabel } from '../i18n/billing';
import { formatShortDate } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import type { AiUsageSummary } from '../../../backend/src/types/domain';

interface Props {
  lang: Language;
}

interface UnifiedUserRow {
  key: string;
  telegramId?: string;
  username?: string;
  displayName?: string;
  targetCalories?: number;
  status: 'admin' | 'active' | 'expired' | 'revoked' | 'not_allowed';
  expiresAt: string | null;
  source?: string;
  allowId?: string;
  hasProfile: boolean;
}

export function AdminTab({ lang }: Props) {
  const kcalUnit = lang === 'id' ? 'kkal' : 'kcal';
  const localDateKey = (iso: string): string => {
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return iso.slice(0, 10);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const txt = uiText[lang];
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [duration, setDuration] = useState<'7' | '30' | '90' | 'lifetime'>('30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pilot, setPilot] = useState<MealCheckPilot>();
  const [loadingPilot, setLoadingPilot] = useState(false);
  const [aiUsage, setAiUsage] = useState<AiUsageSummary>();
  const [loadingAi, setLoadingAi] = useState(false);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UnifiedUserRow | null>(null);
  const id = lang === 'id';
  const genericError = id ? 'Terjadi kesalahan. Coba lagi.' : 'Something went wrong. Please try again.';
  const loadAiUsage = async () => {
    setLoadingAi(true);
    setError('');
    try { setAiUsage(await api.getAdminAiUsage()); }
    catch { setError(id ? 'Data biaya AI belum termuat.' : 'Could not load AI usage metrics.'); }
    finally { setLoadingAi(false); }
  };
  const loadPilot = async () => {
    setLoadingPilot(true);
    setError('');
    try { setPilot(await api.getMealCheckPilot()); }
    catch { setError(id ? 'Data pilot belum termuat.' : 'Could not load pilot metrics.'); }
    finally { setLoadingPilot(false); }
  };

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getAdminOverview();
      setOverview(res);
    } catch {
      setError(genericError);
    }
  }, [genericError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGrant = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setBusy(true);
    setError('');
    try {
      const days = duration === 'lifetime' ? null : Number(duration);
      await api.grantAdminUser(identifier.trim(), days);
      setIdentifier('');
      await load();
    } catch {
      setError(genericError);
    } finally {
      setBusy(false);
    }
  };

  // Deduplicate registeredUsers + allowedUsers into one unified list
  const unifiedUsers = useMemo<UnifiedUserRow[]>(() => {
    if (!overview) return [];
    const rows = new Map<string, UnifiedUserRow>();

    for (const u of overview.registeredUsers) {
      rows.set(`id_${u.telegramId}`, {
        key: `id_${u.telegramId}`,
        telegramId: u.telegramId,
        username: u.username?.replace(/^@/, '').toLowerCase(),
        displayName: u.firstName,
        targetCalories: u.targetCalories,
        status: u.accessStatus,
        expiresAt: u.accessExpiresAt,
        hasProfile: true
      });
    }

    for (const a of overview.allowedUsers) {
      const existingById = a.telegramId ? rows.get(`id_${a.telegramId}`) : undefined;
      const existingByName =
        !existingById && a.username
          ? Array.from(rows.values()).find((r) => r.username === a.username)
          : undefined;
      const existing = existingById ?? existingByName;

      if (existing) {
        existing.allowId = a.id;
        existing.source = a.source;
        if (!existing.expiresAt) existing.expiresAt = a.expiresAt;
        if (!existing.displayName && a.displayName) existing.displayName = a.displayName;
      } else {
        const isExpired =
          a.status === 'active' &&
          a.expiresAt !== null &&
          new Date(a.expiresAt).getTime() <= Date.now();
        rows.set(a.id, {
          key: a.id,
          telegramId: a.telegramId,
          username: a.username,
          displayName: a.displayName,
          status: a.status === 'revoked' ? 'revoked' : isExpired ? 'expired' : 'active',
          expiresAt: a.expiresAt,
          source: a.source,
          allowId: a.id,
          hasProfile: false
        });
      }
    }

    return Array.from(rows.values());
  }, [overview]);

  if (!overview) {
    return (
      <div className="card">
        {error ? <div className="error-banner">{error}</div> : <p className="muted">{txt.loading}</p>}
      </div>
    );
  }

  const activeCount = unifiedUsers.filter(
    (u) => u.status === 'active' || u.status === 'admin'
  ).length;

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}

      <div className="kpi-grid">
        <div className="kpi-box">
          <div className="kpi-label">{txt.totalUsers}</div>
          <div className="kpi-value">{unifiedUsers.length}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">{txt.activeAllowed}</div>
          <div className="kpi-value">{activeCount}</div>
        </div>
      </div>

      <section className="card coach-card">
        <div className="dashboard-card-heading">
          <h2>{id ? 'Pemakaian & Biaya AI (30 hari)' : 'AI Usage & Unit Cost (30d)'}</h2>
          <button type="button" className="btn btn-secondary" disabled={loadingAi} onClick={() => void loadAiUsage()}>
            {loadingAi ? '…' : id ? 'Muat biaya AI' : 'Load AI cost'}
          </button>
        </div>
        <p className="muted">
          {id
            ? 'Target biaya rata-rata < Rp3.000/user/bulan. Hit cache & catatan ulang berbiaya Rp0.'
            : 'Target average serve cost < Rp3,000/user/month. Cache hits & repeat logs cost Rp0.'}
        </p>
        {aiUsage && (
          <>
            <dl className="pilot-metrics">
              <div><dt>{id ? 'Total panggilan AI' : 'Total AI calls'}</dt><dd>{formatNumber(aiUsage.totalCalls, lang)}</dd></div>
              <div><dt>{id ? 'Cache hit (Rp0)' : 'Cache hits ($0)'}</dt><dd>{formatNumber(aiUsage.cacheHits, lang)}</dd></div>
              <div><dt>{id ? 'Metadata hilang' : 'Missing usage'}</dt><dd>{formatNumber(aiUsage.missingUsageCount, lang)}</dd></div>
              <div><dt>{id ? 'Total biaya (USD / Rp)' : 'Total cost (USD / Rp)'}</dt><dd>${aiUsage.totalCostUsd.toFixed(4)} / Rp{formatNumber(aiUsage.totalCostIdr, lang)}</dd></div>
              <div><dt>{id ? 'Median / user aktif' : 'Median / active user'}</dt><dd>{aiUsage.medianUserCostIdr === null ? '—' : `Rp${formatNumber(aiUsage.medianUserCostIdr, lang)} ($${aiUsage.medianUserCostUsd!.toFixed(4)})`}</dd></div>
              <div><dt>{id ? 'P90 / user aktif' : 'P90 / active user'}</dt><dd>{aiUsage.p90UserCostIdr === null ? '—' : `Rp${formatNumber(aiUsage.p90UserCostIdr, lang)} ($${aiUsage.p90UserCostUsd!.toFixed(4)})`}</dd></div>
              <div><dt>{id ? 'Rata-rata latensi' : 'Avg latency'}</dt><dd>{formatNumber(aiUsage.avgLatencyMs, lang)} ms</dd></div>
              <div><dt>{id ? 'User aktif AI' : 'Active AI users'}</dt><dd>{formatNumber(aiUsage.activeUsersWithAi, lang)}</dd></div>
            </dl>
            {Object.keys(aiUsage.byFeature).length > 0 && (
              <>
                <h3>{id ? 'Per fitur' : 'By feature'}</h3>
                <dl className="growth-results">
                  {Object.entries(aiUsage.byFeature).map(([feature, stat]) => (
                    <div key={feature}>
                      <dt>{feature}</dt>
                      <dd>{stat.calls} {id ? 'panggilan' : 'calls'} ({stat.cacheHits} cache) · ${stat.costUsd.toFixed(4)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {Object.keys(aiUsage.byModel).length > 0 && (
              <>
                <h3>{id ? 'Per model' : 'By model'}</h3>
                <dl className="growth-results">
                  {Object.entries(aiUsage.byModel).map(([model, stat]) => (
                    <div key={model}>
                      <dt>{model}</dt>
                      <dd>{stat.calls} {id ? 'panggilan' : 'calls'} · ${stat.costUsd.toFixed(4)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </>
        )}
      </section>

      <section className="card" aria-labelledby="pilot-heading">
        <div className="dashboard-card-heading"><h2 className="dashboard-section-title" id="pilot-heading">{id ? 'Pilot cek makanan' : 'Meal check pilot'}</h2>
          <button className="btn btn-secondary" type="button" disabled={loadingPilot} onClick={() => void loadPilot()}>
            {loadingPilot ? '…' : id ? 'Lihat metrik' : 'View metrics'}</button></div>
        <p className="muted">{id ? 'Profil baru dalam 60 hari, dari hingga 100 profil terakhir.' : 'New profiles in the past 60 days, from up to 100 recent profiles.'}</p>
        {pilot && <dl className="pilot-metrics">
          {([[id ? 'Profil selesai' : 'Completed profiles', pilot.profiles], [id ? 'Pernah cek makanan' : 'Tried a meal check', pilot.triedCheck],
            [id ? 'Cek pada 2+ hari' : 'Checked on 2+ days', pilot.repeatCheck], [id ? 'Pembeli Stars' : 'Stars buyers', pilot.starsBuyers],
            [id ? 'Pembelian Stars berulang' : 'Repeat Stars buyers', pilot.repeatStarsBuyers]] as const).map(([label, count]) =>
              <div key={label}><dt>{label}</dt><dd>{formatNumber(count, lang)}</dd></div>)}
        </dl>}
      </section>

      <div className="card">
        <div className="card-title">
          <span>{txt.accessModeLabel}</span>
          <div className="segmented">
            <button
              className={overview.accessMode === 'invite_only' ? 'active' : ''}
              onClick={async () => {
                await api.setAccessMode('invite_only');
                await load();
              }}
            >
              {txt.inviteOnly}
            </button>
            <button
              className={overview.accessMode === 'open' ? 'active' : ''}
              onClick={async () => {
                await api.setAccessMode('open');
                await load();
              }}
            >
              {txt.openMode}
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">{txt.addUserTitle}</div>
        <form className="quick-form admin-grant" onSubmit={handleGrant}>
          <label className="admin-grant-id">{id ? 'Nama pengguna atau ID Telegram' : 'Username or Telegram ID'}<input
            className="input"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={txt.addUserPlaceholder}
          /></label>
          <div className="admin-grant-duration" style={{ flex: '1 1 240px' }}>
            <div style={{ fontSize: 13, marginBottom: 6 }}>{id ? 'Durasi akses' : 'Access duration'}</div>
            <div className="choice-chip-grid" role="radiogroup" aria-label={id ? 'Durasi akses' : 'Access duration'}>
              {(['7', '30', '90'] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  role="radio"
                  aria-checked={duration === days}
                  className={`choice-chip${duration === days ? ' active' : ''}`}
                  onClick={() => setDuration(days)}
                >
                  {countLabel(Number(days), 'day', lang)}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={duration === 'lifetime'}
                className={`choice-chip${duration === 'lifetime' ? ' active' : ''}`}
                onClick={() => setDuration('lifetime')}
              >
                {txt.lifetime}
              </button>
            </div>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? '...' : txt.grantBtn}
          </button>
        </form>
      </div>

      {overview.pendingRequests.length > 0 && (
        <div className="card">
          <div className="card-title">{txt.pendingRequests}</div>
          {overview.pendingRequests.map((req) => (
            <div key={req.telegramId} className="meal-item">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {req.firstName || 'User'} {req.username ? `(@${req.username})` : ''}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  ID: {req.telegramId}
                </div>
              </div>
              <div className="meal-actions">
                <button
                  className="btn btn-primary"
                  style={{ padding: '5px 9px', fontSize: 11 }}
                  onClick={async () => {
                    await api.resolveAccessRequest(req.telegramId, 'approve', 30);
                    await load();
                  }}
                >
                  {txt.approve30d}
                </button>
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 11 }}
                  onClick={async () => {
                    await api.resolveAccessRequest(req.telegramId, 'reject');
                    await load();
                  }}
                >
                  {txt.reject}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="card-title">{txt.registeredUsers}</div>
        {unifiedUsers.length === 0 ? (
          <p className="muted">{txt.noRegisteredUsers}</p>
        ) : (
          unifiedUsers.map((u) => {
            const title =
              u.displayName && u.displayName !== '.'
                ? `${u.displayName}${u.username ? ` (@${u.username})` : ''}`
                : u.username
                  ? `@${u.username}`
                  : `ID ${u.telegramId}`;

            const statusLabel =
              u.status === 'admin'
                ? txt.accessAdmin
                : u.status === 'revoked'
                  ? txt.revoked
                  : u.status === 'expired'
                    ? (id ? 'Kedaluwarsa' : 'Expired')
                    : u.status === 'active'
                      ? u.expiresAt
                        ? formatShortDate(localDateKey(u.expiresAt), lang)
                        : txt.lifetime
                      : txt.accessNotAllowed;

            return (
              <div key={u.key} className="meal-item">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{title}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {u.telegramId ? `ID ${u.telegramId}` : ''}
                    {u.targetCalories ? ` • ${formatNumber(u.targetCalories, lang)} ${kcalUnit}` : ''}
                    {` • `}
                    <strong>{statusLabel}</strong>
                    {` (${accessSourceLabel(u.source, lang)})`}
                  </div>
                </div>
                {u.status !== 'admin' && (
                  <div className="meal-actions">
                    {u.status !== 'active' && (
                      <button
                        className="btn btn-primary"
                        style={{ padding: '5px 8px', fontSize: 11 }}
                        onClick={async () => {
                          await api.grantAdminUser(u.telegramId ?? `@${u.username}`, 30);
                          await load();
                        }}
                      >
                        {txt.grant30d}
                      </button>
                    )}
                    {u.status === 'active' && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', fontSize: 11 }}
                        onClick={async () => {
                          await api.revokeAdminUser(u.allowId ?? u.telegramId ?? u.username ?? '');
                          await load();
                        }}
                      >
                        {txt.revoke}
                      </button>
                    )}
                    {u.hasProfile && u.telegramId && (
                      <button
                        className="btn btn-ghost"
                        style={{ fontSize: 11 }}
                        onClick={() => setConfirmDeleteUser(u)}
                      >
                        {txt.deleteUser}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <div className="card-title">{txt.recentPayments}</div>
        {overview.recentPayments.length === 0 ? (
          <p className="muted">{txt.noPayments}</p>
        ) : (
          overview.recentPayments.map((p) => (
            <div key={p.id} className="meal-item">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {p.username ? `@${p.username}` : `ID ${p.telegramId}`}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  ⭐ {formatNumber(p.amount, lang)} {p.currency} • +{countLabel(p.daysGranted, 'day', lang)} •{' '}
                  {formatShortDate(localDateKey(p.createdAt), lang)}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {confirmDeleteUser && confirmDeleteUser.telegramId && (
        <div className="card" role="alertdialog" aria-labelledby="confirm-delete-user-title" style={{ borderColor: 'var(--danger)' }}>
          <div className="card-title" id="confirm-delete-user-title">
            {id ? 'Konfirmasi hapus profil' : 'Confirm profile deletion'}
          </div>
          <p className="muted" style={{ marginBottom: 12 }}>
            {id
              ? `Hapus profil ${confirmDeleteUser.displayName || confirmDeleteUser.username || confirmDeleteUser.telegramId} (ID ${confirmDeleteUser.telegramId})? Tindakan ini tidak bisa dibatalkan.`
              : `Delete profile ${confirmDeleteUser.displayName || confirmDeleteUser.username || confirmDeleteUser.telegramId} (ID ${confirmDeleteUser.telegramId})? This cannot be undone.`}
          </p>
          <div className="meal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => setConfirmDeleteUser(null)}
            >
              {id ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={async () => {
                const targetId = confirmDeleteUser.telegramId!;
                setBusy(true);
                setError('');
                try {
                  await api.deleteRegisteredUser(targetId);
                  setConfirmDeleteUser(null);
                  await load();
                } catch {
                  setError(genericError);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {txt.deleteUser}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
