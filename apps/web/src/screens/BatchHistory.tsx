import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TopBar } from '../ui/parts';
import { useFarmMoney } from '../ui/money';
import { fmtDayShort, fmtInt, fmtNum } from '../ui/format';

const signed = (v: number) => `${v < 0 ? '−' : ''}${fmtInt(Math.abs(v))}`;
const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** «История партий»: every closed batch with its result and profit, newest first; filter by block. */
export default function BatchHistory() {
  const m = useFarmMoney();
  const [params] = useSearchParams();
  const [block, setBlock] = useState<string>(params.get('block') ?? 'all');
  const closed = (m.batches ?? []).filter((b) => b.status === 'closed').sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''));
  const blocks = [...new Map(closed.map((b) => [b.houseId, b.houseName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const list = closed.filter((b) => block === 'all' || b.houseId === block);
  const profit = list.reduce((a, b) => a + (m.byBatch?.get(b.id)?.profit ?? 0), 0);

  return (
    <>
      <TopBar title="История партий" sub={`Закрыто: ${closed.length}`} back="/farm" />
      <main className="content">
        {m.error && <div className="banner bad">{m.error}</div>}
        {!m.loaded && !m.error && <p className="pad muted">Загрузка…</p>}
        {m.loaded && !closed.length && <div className="banner info">Закрытых партий пока нет. Партия попадает сюда после «Закрыть партию» в блоке.</div>}
        {!!closed.length && (
          <>
            {blocks.length > 1 && (
              <div className="chips pad" role="group" aria-label="Блок">
                <button className={`chip${block === 'all' ? ' on' : ''}`} aria-pressed={block === 'all'} onClick={() => setBlock('all')}>Все блоки</button>
                {blocks.map(([id, name]) => <button key={id} className={`chip${block === id ? ' on' : ''}`} aria-pressed={block === id} onClick={() => setBlock(id)}>{name}</button>)}
              </div>
            )}
            <div className="grid2 pad">
              <div className="tile"><div className="l">Прибыль за {list.length} парт.</div><div className={`v ${profit < 0 ? 'bad-t' : ''}`}>{signed(profit)}</div></div>
              <div className="tile"><div className="l">Средняя сохранность</div><div className="v">{avg(list.map((b) => b.result?.survivalPct)) != null ? `${fmtNum(avg(list.map((b) => b.result?.survivalPct))!)}%` : '—'}</div></div>
              <div className="tile"><div className="l">Средний вес</div><div className="v">{avg(list.map((b) => b.result?.avgWeightKg)) != null ? `${fmtNum(avg(list.map((b) => b.result?.avgWeightKg))!, 2)} кг` : '—'}</div></div>
              <div className="tile"><div className="l">Средняя конверсия</div><div className="v">{avg(list.map((b) => b.result?.fcr)) != null ? fmtNum(avg(list.map((b) => b.result?.fcr))!, 2) : '—'}</div></div>
            </div>
            <div className="section">
              {list.map((b) => {
                const r = b.result, x = m.byBatch?.get(b.id);
                return (
                  <Link key={b.id} to={`/money/${b.id}`} className="row" style={{ alignItems: 'flex-start', gap: 12 }} aria-label={`Партия ${b.number}`}>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <b style={{ fontWeight: 600 }}>{b.number} · {b.houseName}</b>
                      <span className="small muted">{fmtDayShort(b.placedOn)} → {b.closedAt ? fmtDayShort(b.closedAt.slice(0, 10)) : '—'}{r?.days != null ? ` · ${r.days} дн.` : ''} · посажено {fmtInt(b.placed)}</span>
                      <span className="small num">
                        сохр. {r?.survivalPct != null ? `${fmtNum(r.survivalPct)}%` : '—'} · {r?.avgWeightKg != null ? `${fmtNum(r.avgWeightKg, 2)} кг` : '—'} · FCR {r?.fcr != null ? fmtNum(r.fcr, 2) : '—'} · EPEF {r?.epef != null ? fmtInt(r.epef) : '—'}
                      </span>
                    </span>
                    <span className="num" style={{ textAlign: 'right' }}>
                      <b className={x && x.profit < 0 ? 'bad-t' : x?.revenue ? 'ok-t' : ''}>{x?.revenue ? signed(x.profit) : '—'}</b><br />
                      <span className="small muted">{x?.profitPerKg != null ? `${fmtNum(x.profitPerKg)} /кг` : ''}</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </main>
    </>
  );
}
