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

export function FarmBar() {
  const { session } = useSignedIn();
  const online = useOnline();
  const { farms } = useMyFarms();
  const switchFarm = useSwitchFarm();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (session.role !== 'head') return null;
  const current = farms?.find((f) => f.isCurrent);
  const others = (farms ?? []).filter((f) => !f.isCurrent);

  async function pick(f: FarmSummary) {
    setBusy(f.id); setErr(null);
    try { await switchFarm(f); setOpen(false); } catch (e) { setErr(errText(e)); } finally { setBusy(null); }
  }

  return (
    <div className="farm-bar">
      <button type="button" className="farm-bar-btn" aria-expanded={open} aria-label={`Ферма: ${session.farm.name}. Сменить ферму`} onClick={() => setOpen(!open)}>
        <FarmBadge id={session.farm.id} name={session.farm.name} size={28} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
          <span className="small muted">Ферма</span>
          <b className="farm-bar-name">{session.farm.name}</b>
        </span>
        {current && <span className="small muted num" style={{ whiteSpace: 'nowrap' }}>{current.blocks} бл.</span>}
        {(farms?.length ?? 0) > 1 && <span className="farm-bar-switch">Сменить ▾</span>}
      </button>
      {open && (
        <div className="farm-menu" role="dialog" aria-label="Выбор фермы">
          {err && <div className="err-text" role="alert">{err}</div>}
          {!online && <div className="small warn-t">Нет сети — сменить ферму можно онлайн.</div>}
          <div className="farm-menu-item current" aria-current="true">
            <FarmBadge id={session.farm.id} name={session.farm.name} />
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><b>{session.farm.name}</b><span className="small muted">Открыта сейчас</span></span>
            <span aria-hidden="true">✓</span>
          </div>
          {others.map((f) => (
            <button key={f.id} type="button" className="farm-menu-item" disabled={!online || !!busy} onClick={() => void pick(f)}>
              <FarmBadge id={f.id} name={f.name} />
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                <b>{f.name}</b>
                <span className="small muted">{[f.region, f.address].filter(Boolean).join(', ') || 'адрес не указан'} · {f.blocks} бл. · ≈ {fmtInt(f.areaM2 * f.birdsPerM2)} гол</span>
              </span>
              <span className="small">{busy === f.id ? 'Открываю…' : 'Открыть'}</span>
            </button>
          ))}
          <Link className="farm-menu-all" to="/farms" onClick={() => setOpen(false)}>Все фермы · + новая ферма</Link>
        </div>
      )}
    </div>
  );
}
