import { Link, useParams } from 'react-router-dom';
import { COST_RU, type CostCategory } from '@farm/core';
import { TopBar } from '../ui/parts';
import { useFarmMoney } from '../ui/money';
import { useBatchRecords } from '../ui/batchData';
import { fmtDayShort, fmtInt, fmtNum } from '../ui/format';

const signed = (v: number) => `${v < 0 ? '−' : ''}${fmtInt(Math.abs(v))}`;

/** One batch: its result and its money (costs by item incl. its share of shared costs, sales, payments). */
export default function BatchMoney() {
  const { batchId = '' } = useParams();
  const m = useFarmMoney();
  const batch = m.batches?.find((b) => b.id === batchId);
  const live = useBatchRecords(batch && batch.status !== 'closed' ? batch : null);
  if (!m.loaded) return <><TopBar title="Партия" back="/money" /><main className="content"><p className="pad muted">{m.error ?? 'Загрузка…'}</p></main></>;
  if (!batch) return <><TopBar title="Партия" back="/money" /><main className="content"><p className="pad muted">Партия не найдена</p></main></>;
  const x = m.byBatch!.get(batch.id)!;
  const r = batch.result ?? live.result;
  const sales = (m.debts ?? []).filter((d) => d.h.houseBatchId === batch.houseBatchId);

  return (
    <>
      <TopBar title={`Партия ${batch.number}`} sub={`${batch.houseName} · ${fmtDayShort(batch.placedOn)} → ${batch.closedAt ? fmtDayShort(batch.closedAt.slice(0, 10)) : 'идёт'}`} back="/money" />
      <main className="content">
        <div className="grid2 pad">
          <div className="tile"><div className="l">Прибыль</div><div className={`v ${!x.revenue ? 'muted' : x.profit < 0 ? 'bad-t' : 'ok-t'}`}>{x.revenue ? signed(x.profit) : '—'}</div><div className="small muted">{x.profitPerKg != null ? `${fmtNum(x.profitPerKg)} сом на кг` : 'сдачи ещё нет'}</div></div>
          <div className="tile"><div className="l">Затраты</div><div className="v">{fmtInt(x.totalCost)}</div><div className="small muted">{x.perBirdPlaced != null ? `${fmtInt(x.perBirdPlaced)} на посаженную голову` : ''}</div></div>
          <div className="tile"><div className="l">Выручка</div><div className="v">{fmtInt(x.revenue)}</div><div className={`small ${x.owed > 0 ? 'warn-t' : 'muted'}`}>долг {fmtInt(x.owed)}</div></div>
          <div className="tile" style={x.unpriced ? { borderColor: '#E7B98C' } : undefined}><div className="l">Без цены</div><div className={`v ${x.unpriced ? 'warn-t' : ''}`}>{x.unpriced}</div>{!!x.unpriced && <Link className="small" to="/money?tab=prices">указать →</Link>}</div>
        </div>

        {r && (
          <>
            <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>Итог выращивания{batch.status === 'closed' ? '' : ' (на сегодня)'}</h2>
            <div className="section">
              <div className="row"><span style={{ flex: 1 }}>Посажено · падёж и брак</span><span className="num">{fmtInt(r.placed)} · {fmtInt(r.losses)}</span></div>
              <div className="row"><span style={{ flex: 1 }}>Сдано</span><span className="num">{r.handedBirds ? `${fmtInt(r.handedBirds)} гол · ${fmtInt(r.handedKg)} кг` : '—'}</span></div>
              <div className="row"><span style={{ flex: 1 }}>Сохранность · средний вес</span><span className="num">{r.survivalPct != null ? `${fmtNum(r.survivalPct)}%` : '—'} · {r.avgWeightKg != null ? `${fmtNum(r.avgWeightKg, 2)} кг` : '—'}</span></div>
              <div className="row"><span style={{ flex: 1 }}>Конверсия корма · EPEF</span><span className="num">{r.fcr != null ? fmtNum(r.fcr, 2) : '—'} · {r.epef != null ? fmtInt(r.epef) : '—'}</span></div>
            </div>
          </>
        )}

        <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>Затраты по статьям</h2>
        <div className="section">
          {Object.entries(x.byCategory).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
            <div className="row" key={k}><span style={{ flex: 1 }}>{COST_RU[k as CostCategory]}</span><span className="num">{fmtInt(v)}</span><span className="small muted num" style={{ width: 48, textAlign: 'right' }}>{x.totalCost ? `${Math.round((v / x.totalCost) * 100)}%` : ''}</span></div>
          ))}
          {!!x.sharedShare && <div className="row small muted"><span style={{ flex: 1 }}>в т.ч. доля общих затрат фермы (по посаженным головам)</span><span className="num">{fmtInt(x.sharedShare)}</span></div>}
          {!Object.keys(x.byCategory).length && <div className="row muted">Затрат с ценой пока нет</div>}
        </div>

        <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>Сдачи и оплаты</h2>
        <div className="section">
          {sales.map(({ h, sum, paid, debt }) => (
            <div className="row" key={h.id}>
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><b style={{ fontWeight: 500 }}>{h.buyer} · {fmtDayShort(h.handedOn)}</b><span className="small muted num">{fmtInt(h.birds)} гол · {fmtInt(h.kg)} кг{sum != null ? ` · ${fmtInt(sum)} сом` : ' · нет цены'}</span></span>
              <span className="num" style={{ textAlign: 'right' }}>{sum != null ? <>оплачено {fmtInt(paid)}{debt ? <><br /><b className="warn-t">долг {fmtInt(debt)}</b></> : ''}</> : '—'}</span>
            </div>
          ))}
          {!sales.length && <div className="row muted">Сдач нет</div>}
        </div>
        {batch.status !== 'closed' && <div className="pad"><Link className="btn block" to={`/batch/${batch.id}/close`}>Закрыть партию {batch.number}</Link></div>}
      </main>
    </>
  );
}
