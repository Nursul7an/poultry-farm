import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useOnline, useSignedIn } from '../app';
import { PnlStatement } from '../ui/pnl';
import { errText } from '../ui/people';
import { TopBar } from '../ui/parts';
import { useFarmMoney } from '../ui/money';
import { useBatchRecords } from '../ui/batchData';
import { fmtDayShort, fmtInt, fmtNum } from '../ui/format';


/** One batch: its result and its money (costs by item incl. its share of shared costs, sales, payments). */
export default function BatchMoney() {
  const { batchId = '' } = useParams();
  const { api } = useSignedIn();
  const online = useOnline();
  const nav = useNavigate();
  const loc = useLocation();
  const closedNow = (loc.state as { closed?: string } | null)?.closed;
  const [err, setErr] = useState<string | null>(null);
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
        {closedNow && <div className="banner ok" role="status">Партия {closedNow} закрыта. Итог сохранён; блок пустой — можно начинать новую партию.</div>}
        {err && <div className="banner bad" role="alert">{err}</div>}
        {batch.status === 'closed' && !sales.length && (
          <div className="banner warn" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>Партия закрыта без продажи — выручки нет. Если птица продана, верните партию в работу, запишите продажу и закройте снова.</span>
            <button className="btn" disabled={!online} onClick={() => void api.reopenBatch(batch.id).then(() => nav(`/batch/${batch.id}/close`)).catch((e) => setErr(errText(e)))}>Вернуть в работу и записать продажу</button>
          </div>
        )}
        <PnlStatement p={x.pnl} />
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

        <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>Продажи и оплаты</h2>
        <div className="section">
          {sales.map(({ h, sum, paid, debt }) => (
            <div className="row" key={h.id}>
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><b style={{ fontWeight: 500 }}>{h.buyer} · {fmtDayShort(h.handedOn)}</b><span className="small muted num">{fmtInt(h.birds)} гол · {fmtInt(h.kg)} кг{sum != null ? ` · ${fmtInt(sum)} сом` : ' · нет цены'}</span></span>
              <span className="num" style={{ textAlign: 'right' }}>{sum != null ? <>оплачено {fmtInt(paid)}{debt ? <><br /><b className="warn-t">долг {fmtInt(debt)}</b></> : ''}</> : '—'}</span>
            </div>
          ))}
          {!sales.length && <div className="row muted">Продаж нет</div>}
        </div>
        {batch.status !== 'closed' && <div className="pad"><Link className="btn primary block" to={`/batch/${batch.id}/close`}>Продажа и закрытие партии {batch.number}</Link></div>}
      </main>
    </>
  );
}
