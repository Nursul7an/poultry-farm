import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useOnline, useSignedIn } from '../app';
import type { BatchResultJson, Handover } from '../api/types';
import { TopBar } from '../ui/parts';
import { useBatchRecords } from '../ui/batchData';
import { useFarmMoney } from '../ui/money';
import { PnlStatement } from '../ui/pnl';
import { errText } from '../ui/people';
import { fmtDayShort, fmtInt, fmtNum, parseNum } from '../ui/format';

/**
 * Director: closing a batch = selling it. 1) record the sale(s) with the price per kg of live weight,
 * 2) see the production and financial result, 3) close — the result is stored with the batch, the block is empty.
 */
export default function CloseBatch() {
  const { batchId = '' } = useParams();
  const { api, sync, today } = useSignedIn();
  const online = useOnline();
  const nav = useNavigate();
  const m = useFarmMoney();
  const batch = m.batches?.find((b) => b.id === batchId);
  const recs = useBatchRecords(batch && batch.status !== 'closed' ? batch : null);
  const [sale, setSale] = useState({ buyer: '', birds: '', kg: '', price: '', on: today() });
  const [priceFor, setPriceFor] = useState<Record<string, string>>({});
  const [writeOff, setWriteOff] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!m.loaded) return <><TopBar title="Продажа и закрытие" back="/farm" /><main className="content"><p className="pad muted">{m.error ?? 'Загрузка…'}</p></main></>;
  if (!batch) return <><TopBar title="Продажа и закрытие" back="/farm" /><main className="content"><div className="banner bad">Партия не найдена</div></main></>;
  if (batch.status === 'closed') return <><TopBar title={`Партия ${batch.number}`} back="/farm" /><main className="content"><div className="banner info">Партия уже закрыта. <Link to={`/money/${batch.id}`}>Финансовый итог →</Link></div></main></>;

  const r = recs.result;
  const sales = (m.debts ?? []).filter((d) => d.h.houseBatchId === batch.houseBatchId);
  const priced = sales.filter((d) => d.sum != null);
  const unsold = r ? r.alive - r.handedBirds : null;
  const pnl = m.byBatch!.get(batch.id)!.pnl;
  const birds = parseNum(sale.birds), kg = parseNum(sale.kg), price = parseNum(sale.price);
  const reload = async () => { await Promise.all([m.reload(), recs.reload()]); };

  async function addSale() {
    if (!sale.buyer.trim() || !birds || !kg) { setErr('Укажите покупателя, голов и кг'); return; }
    if (!price || price <= 0) { setErr('Укажите цену за кг живого веса'); return; }
    if (unsold != null && birds > unsold + 0.5) { setErr(`Непроданных живых ${fmtInt(unsold)} гол — проверьте количество`); return; }
    setBusy(true); setErr(null);
    const h: Handover = { id: crypto.randomUUID(), houseBatchId: batch!.houseBatchId, handedOn: sale.on, buyer: sale.buyer.trim(), birds, kg, pricePerKg: price };
    try { await api.push('handover', h); await reload(); setSale({ ...sale, birds: '', kg: '' }); }
    catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  }
  async function close() {
    if (!r) return;
    if (!priced.length && !writeOff) { setErr('Запишите продажу с ценой — или отметьте, что партия списана без продажи'); return; }
    if (sales.length > priced.length) { setErr('У продажи нет цены — укажите цену за кг'); return; }
    setBusy(true); setErr(null);
    const result: BatchResultJson = { ...r, finance: { revenue: pnl.revenue, cost: pnl.cost, profit: pnl.profit, byCategory: m.byBatch!.get(batch!.id)!.byCategory, pricePerKg: pnl.pricePerKg, costPerKg: pnl.costPerKg, profitPerKg: pnl.profitPerKg, writtenOff: !priced.length } };
    try {
      await api.closeBatch(batch!.id, result);
      await sync.refresh();
      nav(`/money/${batch!.id}`, { replace: true, state: { closed: batch!.number } });
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <>
      <TopBar title={`Продажа и закрытие ${batch.number}`} sub={`${batch.houseName} · посадка ${fmtDayShort(batch.placedOn)}`} back="/farm" />
      <main className="content" style={{ paddingBottom: 'calc(200px + env(safe-area-inset-bottom))' }}>
        {!online && <div className="banner warn">Нет сети. Продажа и закрытие — только онлайн.</div>}
        {(err || recs.error) && <div className="banner bad" role="alert">{err ?? recs.error}</div>}

        <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>1. Продажа</h2>
        {r && <p className="pad small muted" style={{ margin: 0 }}>Живых в блоке {fmtInt(r.alive)} гол · продано {fmtInt(r.handedBirds)} · <b>не продано {fmtInt(Math.max(0, unsold ?? 0))}</b></p>}
        <div className="section">
          {sales.map(({ h, sum }) => (
            <div className="row" key={h.id} style={{ flexWrap: 'wrap', gap: 8 }}>
              <span style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column' }}>
                <b style={{ fontWeight: 500 }}>{h.buyer} · {fmtDayShort(h.handedOn)}</b>
                <span className="small muted num">{fmtInt(h.birds)} гол · {fmtInt(h.kg)} кг · {fmtNum(h.kg / h.birds, 2)} кг/гол</span>
              </span>
              {sum != null ? <b className="num">{fmtInt(sum)} сом</b> : (
                <>
                  <input className="input" style={{ width: 120 }} inputMode="decimal" aria-label={`Цена за кг: ${h.buyer}`} placeholder="сом/кг" value={priceFor[h.id] ?? ''} onChange={(e) => setPriceFor({ ...priceFor, [h.id]: e.target.value })} />
                  <button className="btn primary" disabled={!parseNum(priceFor[h.id] ?? '') || !online} onClick={() => void api.setPrice({ kind: 'sale', refId: h.id, unitPrice: parseNum(priceFor[h.id]!)! }).then(reload)}>OK</button>
                </>
              )}
            </div>
          ))}
          {!sales.length && <div className="row muted">Продаж ещё нет</div>}
        </div>
        <form className="formrow" aria-label="Новая продажа" onSubmit={(e) => { e.preventDefault(); void addSale(); }}>
          <div className="grid2">
            <label className="field"><span>Покупатель</span><input className="input text" value={sale.buyer} placeholder="Мясокомбинат…" onChange={(e) => setSale({ ...sale, buyer: e.target.value })} /></label>
            <label className="field"><span>Дата</span><input className="input text" type="date" max={today()} value={sale.on} onChange={(e) => setSale({ ...sale, on: e.target.value })} /></label>
          </div>
          <div className="grid3">
            <label className="field"><span>Голов</span><input className="input" inputMode="numeric" value={sale.birds} onChange={(e) => setSale({ ...sale, birds: e.target.value })} /></label>
            <label className="field"><span>Кг живого веса</span><input className="input" inputMode="decimal" value={sale.kg} onChange={(e) => setSale({ ...sale, kg: e.target.value })} /></label>
            <label className="field"><span>Цена за кг, сом</span><input className="input" inputMode="decimal" value={sale.price} onChange={(e) => setSale({ ...sale, price: e.target.value })} /></label>
          </div>
          {birds && kg ? <span className="num">Средний вес {fmtNum(kg / birds, 2)} кг{price ? <> · сумма <b>{fmtInt(kg * price)} сом</b></> : null}</span> : null}
          <button className="btn primary block" disabled={busy || !online}>Записать продажу</button>
        </form>

        <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>2. Итог выращивания</h2>
        {r ? (
          <div className="section">
            <div className="row"><span style={{ flex: 1 }}>Посажено · падёж и брак</span><span className="num">{fmtInt(r.placed)} · {fmtInt(r.losses)}</span></div>
            <div className="row"><span style={{ flex: 1 }}>Сохранность · средний вес</span><span className="num">{r.survivalPct != null ? `${fmtNum(r.survivalPct)}%` : '—'} · {r.avgWeightKg != null ? `${fmtNum(r.avgWeightKg, 2)} кг` : '—'}</span></div>
            <div className="row"><span style={{ flex: 1 }}>Корма · конверсия (FCR)</span><span className="num">{fmtNum(r.feedKg / 1000)} т · {r.fcr != null ? fmtNum(r.fcr, 2) : '—'}</span></div>
            <div className="row"><span style={{ flex: 1 }}>Дней · EPEF</span><span className="num">{r.days ?? '—'} · {r.epef != null ? fmtInt(r.epef) : '—'}</span></div>
            {r.unaccounted != null && r.unaccounted !== 0 && <div className="row warn-t">Не сходится на {fmtInt(Math.abs(r.unaccounted))} гол (посажено − падёж − продано)</div>}
          </div>
        ) : <p className="pad muted">Считаю…</p>}

        <PnlStatement p={pnl} title="3. Финансовый итог" />
        {!priced.length && (
          <label className="pad" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input type="checkbox" checked={writeOff} onChange={(e) => setWriteOff(e.target.checked)} style={{ width: 22, height: 22 }} />
            <span>Партия списана без продажи (гибель, брак)</span>
          </label>
        )}
      </main>
      <div className="sticky-save">
        <button className="btn primary big block" disabled={busy || !online || !r || (!priced.length && !writeOff)} onClick={() => void close()}>
          {priced.length || writeOff ? `Закрыть партию ${batch.number}` : 'Сначала запишите продажу'}
        </button>
        <span className="small muted">После закрытия записи партии не меняются; блок становится пустым.</span>
      </div>
    </>
  );
}
