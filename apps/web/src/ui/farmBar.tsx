/** The director always sees which farm is open; one tap opens the list to switch. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOnline, useSignedIn } from '../app';
import type { FarmSummary } from '../api/types';
import { errText } from './people';
import { fmtInt } from './format';

const COLORS = ['#0D5C7D', '#7A4FA0', '#1D7044', '#A35200', '#3A4FA0', '#8A2F5B'];
/** A stable colour per farm, so two farms never look the same. */
export function farmColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length]!;
}
export const farmInitials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function FarmBadge({ id, name, size = 32 }: { id: string; name: string; size?: number }) {
  return <span className="farm-badge" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42, background: farmColor(id) }}>{farmInitials(name)}</span>;
}

/** Director's farms, cached for offline display (switching itself needs a connection). */
export function useMyFarms() {
  const { api, session } = useSignedIn();
  const online = useOnline();
  const key = `farm-my-farms-${session.userId}`;
  const [farms, setFarms] = useState<FarmSummary[] | null>(() => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } });
  const reload = async () => {
    try { const f = await api.myFarms(); setFarms(f); try { localStorage.setItem(key, JSON.stringify(f)); } catch { /* */ } } catch { /* offline */ }
  };
  useEffect(() => { void reload(); }, [api, online, session.farm.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { farms, reload };
}

/** Switch the open farm: the whole app (blocks, feed, money, people) then shows that farm. */
export function useSwitchFarm() {
  const { api, setSession } = useSignedIn();
  const nav = useNavigate();
  return async (f: { id: string; name: string }) => {
    const s = await api.switchFarm(f.id);
    setSession(s);
    nav('/farm', { replace: true, state: { switched: f.name } });
  };
}

/**
 * The open farm, inside every screen's header (director): badge + name + ▾. One tap opens a panel with all farms
 * as large cards; choosing one shows «Открываю ферму …» until the whole app has switched.
 */
export function FarmSwitch() {
  const { session } = useSignedIn();
  const online = useOnline();
  const { farms } = useMyFarms();
  const switchFarm = useSwitchFarm();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<FarmSummary | null>(null);
  const many = (farms?.length ?? 0) > 1;

  async function pick(f: FarmSummary) {
    setBusy(f); setErr(null);
    try { await switchFarm(f); } catch (e) { setErr(errText(e)); setBusy(null); }
  }

  return (
    <>
      <button type="button" className="farm-switch" aria-haspopup="dialog" aria-label={`Ферма: ${session.farm.name}. Сменить ферму`} onClick={() => setOpen(true)}>
        <FarmBadge id={session.farm.id} name={session.farm.name} size={20} />
        <span className="farm-switch-name">{session.farm.name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && !busy && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Выбор фермы" onClick={(e) => e.stopPropagation()}>
            <h2>Фермы</h2>
            <p className="small muted" style={{ margin: 0 }}>Приложение показывает одну ферму: её блоки, корм, работников и финансы.</p>
            {err && <div className="err-text" role="alert">{err}</div>}
            {!online && <div className="small warn-t">Нет сети — сменить ферму можно онлайн.</div>}
            {[...(farms ?? [{ id: session.farm.id, name: session.farm.name, region: session.farm.region ?? null, address: session.farm.address ?? null, blocks: 0, areaM2: 0, birdsPerM2: 17, isCurrent: true }])]
              .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || a.name.localeCompare(b.name)).map((f) => (
              <button key={f.id} type="button" className={`farm-pick${f.isCurrent ? ' current' : ''}`} disabled={f.isCurrent || !online} onClick={() => void pick(f)} aria-current={f.isCurrent ? 'true' : undefined}>
                <FarmBadge id={f.id} name={f.name} size={40} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                  <b style={{ fontSize: 17 }}>{f.name}</b>
                  <span className="small muted">{[f.region, f.address].filter(Boolean).join(', ') || 'адрес не указан'}</span>
                  <span className="small muted num">{f.blocks} бл. · ≈ {fmtInt(f.areaM2 * f.birdsPerM2)} гол</span>
                </span>
                <span className={f.isCurrent ? 'small ok-t' : 'btn primary'} style={f.isCurrent ? undefined : { minHeight: 40 }}>{f.isCurrent ? 'Открыта ✓' : 'Открыть'}</span>
              </button>
            ))}
            {!many && <p className="small muted" style={{ margin: 0 }}>Другой фермы пока нет.</p>}
            <Link className="btn block" to="/farms" onClick={() => setOpen(false)}>Управление фермами · + новая</Link>
            <button type="button" className="btn block" onClick={() => setOpen(false)}>Закрыть</button>
          </div>
        </div>
      )}
      {busy && (
        <div className="switching" role="status" aria-live="polite">
          <FarmBadge id={busy.id} name={busy.name} size={56} />
          <b style={{ fontSize: 20 }}>Открываю ферму «{busy.name}»…</b>
          <span className="muted">Загружаю её блоки, корм и финансы</span>
        </div>
      )}
    </>
  );
}
