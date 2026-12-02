import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOnline, useSignedIn } from '../app';
import type { FarmSummary } from '../api/types';
import { TopBar } from '../ui/parts';
import { FarmForm, mapUrl, useRun } from '../ui/people';
import { FarmBadge, useMyFarms, useSwitchFarm } from '../ui/farmBar';
import { fmtInt } from '../ui/format';

/**
 * «Мои фермы»: one card per farm. The open farm is marked; «Открыть» switches the whole app to another farm.
 * Each farm has its own blocks, workers, feed warehouse and money.
 */
export default function Farms() {
  const { api, session, setSession } = useSignedIn();
  const online = useOnline();
  const nav = useNavigate();
  const { run, busy, banner } = useRun();
  const { farms } = useMyFarms();
  const switchFarm = useSwitchFarm();
  const [adding, setAdding] = useState(false);

  const card = (f: FarmSummary) => (
    <article key={f.id} className={`farm-card${f.isCurrent ? ' current' : ''}`} aria-label={f.name}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <FarmBadge id={f.id} name={f.name} size={44} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <b style={{ fontSize: 18 }}>{f.name}</b>
          <span className="small muted">{[f.region, f.address].filter(Boolean).join(', ') || 'Адрес не указан'}</span>
        </span>
        {f.isCurrent && <span className="chip on" style={{ cursor: 'default', minHeight: 28, fontSize: 12 }}>Открыта</span>}
      </div>
      <div className="block-stats small muted">
        <span>Блоков<br /><b>{f.blocks}</b></span>
        <span>Площадь<br /><b>{fmtInt(f.areaM2)} м²</b></span>
        <span>Вместимость<br /><b>≈ {fmtInt(f.areaM2 * f.birdsPerM2)}</b></span>
      </div>
      {f.isCurrent ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <Link className="btn" style={{ flex: 1 }} to="/farm">На главную</Link>
          <Link className="btn" style={{ flex: 1 }} to="/people">Изменить</Link>
          {session.farm.lat != null && session.farm.lng != null && <a className="btn" href={mapUrl(session.farm.lat, session.farm.lng)} target="_blank" rel="noreferrer">Карта</a>}
        </div>
      ) : (
        <button className="btn primary block" disabled={busy || !online} onClick={() => void run(() => switchFarm(f))}>Открыть эту ферму</button>
      )}
    </article>
  );

  return (
    <>
      <TopBar title="Мои фермы" sub={`Открыта: ${session.farm.name}`} back="/more" />
      <main className="content">
        {!online && <div className="banner warn">Нет сети. Переключать и создавать фермы можно только онлайн.</div>}
        {banner}
        <p className="pad small muted" style={{ margin: 0 }}>Приложение всегда показывает одну ферму — ту, что открыта (вверху экрана). У каждой фермы свои блоки, работники, склад кормов и финансы. Работник видит только свою ферму.</p>
        {farms && <div className="farm-cards pad">{[...farms].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)).map(card)}</div>}
        {!farms && <p className="pad muted">{online ? 'Загрузка…' : 'Список ферм появится, когда будет связь'}</p>}

        {adding ? (
          <>
            <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>Новая ферма</h2>
            <FarmForm farm={{ name: '', tz: session.farm.tz, dayStartHour: session.farm.dayStartHour, birdsPerM2: 17 }} busy={busy || !online} submit="Создать и открыть ферму"
              onSave={(f) => { let s = session; void run(async () => { s = await api.createFarm(f); }).then((ok) => { if (ok) { setSession(s); nav('/setup', { replace: true }); } }); }} />
            <div className="pad"><button className="btn block" onClick={() => setAdding(false)}>Отмена</button></div>
          </>
        ) : (
          <div className="pad"><button className="btn block big" disabled={!online} onClick={() => setAdding(true)}>+ Новая ферма</button></div>
        )}
      </main>
    </>
  );
}
