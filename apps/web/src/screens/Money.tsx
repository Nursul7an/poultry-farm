import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { COST_RU, FEED_TYPE_RU, type CostCategory } from '@farm/core';
import { useOnline, useSignedIn } from '../app';
import type { Price } from '../api/types';
import { TopBar } from '../ui/parts';
import { useFarmMoney } from '../ui/money';
import { errText } from '../ui/people';
import { FEED_KIND_RU, useWarehouse } from '../ui/feedStock';
import { fmtDayShort, fmtInt, fmtNum, parseNum } from '../ui/format';

const CATS: CostCategory[] = ['energy', 'wages', 'litter', 'vet', 'transport', 'other'];
const TABS = [['batches', 'Партии'], ['prices', 'Нужна цена'], ['costs', 'Затраты'], ['debts', 'Долги']] as const;
type Tab = (typeof TABS)[number][0];
const signed = (v: number) => `${v < 0 ? '−' : ''}${fmtInt(Math.abs(v))}`;

/** Director only (FR-23): the farm's money by batch, prices still missing, costs and buyers' debts. Server only. */
export default function Money() {
  const { api, today } = useSignedIn();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'batches';
  const m = useFarmMoney();
  const { lots } = useWarehouse();
  const [input, setInput] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cost, setCost] = useState<{ cat: CostCategory; amount: string; comment: string; batch: string }>({ cat: 'energy', amount: '', comment: '', batch: 'shared' });

  async function run(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try { await fn(); await m.reload(); setMsg({ ok: true, text: ok }); return true; }
    catch (e) { setMsg({ ok: false, text: errText(e) }); return false; }
  }

  const batches = [...(m.batches ?? [])].sort((a, b) => Number(a.status === 'closed') - Number(b.status === 'closed') || b.placedOn.localeCompare(a.placedOn));
  const price = m.price ?? (() => null);
  const open = batches.filter((b) => b.status !== 'closed');
  const closed = batches.filter((b) => b.status === 'closed');
  const sum = (ids: typeof batches, f: (x: NonNullable<ReturnType<NonNullable<typeof m.byBatch>['get']>>) => number) => ids.reduce((a, b) => a + (m.byBatch?.get(b.id) ? f(m.byBatch.get(b.id)!) : 0), 0);
  const totalDebt = (m.debts ?? []).reduce((a, d) => a + Math.max(0, d.debt ?? 0), 0);

  type Pending = { key: string; kind: Price['kind']; refId: string; what: string; who: string; qty: number; unit: string };
  const hbName = (hb: string) => batches.find((b) => b.houseBatchId === hb);
  const pending: Pending[] = !m.loaded ? [] : [
    ...batches.filter((b) => price('chick', b.id) == null).map((b) => ({ key: 'chick' + b.id, kind: 'chick' as const, refId: b.id, what: `Цыплята ${b.number}`, who: `${b.houseName} · ${fmtInt(b.waybill)} по накладной`, qty: b.waybill, unit: 'за голову' })),
    ...lots.filter((l) => price('feed', l.id) == null).map((l) => ({ key: l.id, kind: 'feed' as const, refId: l.id, what: `Склад · ${FEED_KIND_RU[l.feedType]} ${fmtNum(l.kg / 1000)} т${l.product ? ` · ${l.product}` : ''}`, who: `пришёл ${fmtDayShort(l.receivedOn)}`, qty: l.kg / 1000, unit: 'за тонну' })),
    ...(m.ops?.feed ?? []).filter((f) => price('feed', f.id) == null).map((f) => ({ key: f.id, kind: 'feed' as const, refId: f.id, what: `Корм ${hbName(f.houseBatchId)?.number ?? ''} · ${FEED_TYPE_RU[f.feedType]} ${fmtNum(f.tonnes)} т`, who: fmtDayShort(f.deliveredOn), qty: f.tonnes, unit: 'за тонну' })),
    ...(m.ops?.health ?? []).filter((e) => e.kind === 'treatment' && price('medicine', e.id) == null).map((e) => ({ key: e.id, kind: 'medicine' as const, refId: e.id, what: `Лечение ${hbName(e.houseBatchId)?.number ?? ''} · ${e.product}`, who: fmtDayShort(e.eventOn), qty: 1, unit: 'за курс' })),
    ...(m.ops?.handovers ?? []).filter((h) => price('sale', h.id) == null).map((h) => ({ key: h.id, kind: 'sale' as const, refId: h.id, what: `Сдача ${hbName(h.houseBatchId)?.number ?? ''} · ${h.buyer} · ${fmtInt(h.kg)} кг`, who: fmtDayShort(h.handedOn), qty: h.kg, unit: 'за кг' })),
  ];

  return (
    <>
      <TopBar title="Финансы" sub="Только директор" />
      <main className="content">
        {!online && <div className="banner warn">Нет сети. Финансы хранятся только на сервере — подключитесь.</div>}
        {(msg || m.error) && <div className={`banner ${msg?.ok ? 'ok' : 'bad'}`} role="status">{msg?.text ?? m.error}</div>}

        <div className="grid2 pad">
          <div className="tile"><div className="l">Прибыль закрытых партий</div><div className={`v ${sum(closed, (x) => x.profit) < 0 ? 'bad-t' : ''}`}>{m.loaded ? signed(sum(closed, (x) => x.profit)) : '…'}</div><div className="small muted">{closed.length} парт.</div></div>
          <div className="tile"><div className="l">Вложено в идущие</div><div className="v">{m.loaded ? fmtInt(sum(open, (x) => x.totalCost)) : '…'}</div><div className="small muted">{open.length} парт.</div></div>
          <div className="tile"><div className="l">Долг покупателей</div><div className={`v ${totalDebt ? 'warn-t' : ''}`}>{m.loaded ? fmtInt(totalDebt) : '…'}</div></div>
          <div className="tile" style={pending.length ? { borderColor: '#E7B98C' } : undefined}><div className="l">Без цены</div><div className={`v ${pending.length ? 'warn-t' : ''}`}>{m.loaded ? pending.length : '…'}</div></div>
        </div>

        <div className="seg pad" role="tablist" aria-label="Разделы финансов">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setMsg(null); setParams({ tab: k }, { replace: true }); }}>
              {l}{k === 'prices' && pending.length ? ` · ${pending.length}` : ''}
            </button>
          ))}
        </div>

        {tab === 'batches' && (
          <div className="section" role="tabpanel" aria-label="Партии">
            {batches.map((b) => {
              const x = m.byBatch?.get(b.id);
              return (
                <Link key={b.id} to={`/money/${b.id}`} className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <b style={{ fontWeight: 600 }}>{b.number} · {b.houseName}</b>
                    <span className="small muted">{b.status === 'closed' ? `закрыта ${b.closedAt ? fmtDayShort(b.closedAt.slice(0, 10)) : ''}` : `идёт с ${fmtDayShort(b.placedOn)}`}{x?.unpriced ? ` · без цены: ${x.unpriced}` : ''}</span>
                    {x && <span className="small num">затраты {fmtInt(x.totalCost)} · выручка {fmtInt(x.revenue)}</span>}
                  </span>
                  {x && (
                    <span className="num" style={{ textAlign: 'right' }}>
                      <b className={!x.revenue ? 'muted' : x.profit < 0 ? 'bad-t' : 'ok-t'}>{x.revenue ? signed(x.profit) : '—'}</b><br />
                      <span className="small muted">{x.profitPerKg != null ? `${fmtNum(x.profitPerKg)} /кг` : 'нет сдачи'}</span>
                    </span>
                  )}
                  <span aria-hidden="true">›</span>
                </Link>
              );
            })}
            {m.loaded && !batches.length && <div className="row muted">Партий ещё нет. Финансы считаются по партиям блоков.</div>}
            <Link to="/batches" className="row" style={{ justifyContent: "center", fontWeight: 600 }}>История закрытых партий →</Link>
          </div>
        )}

        {tab === 'prices' && (
          <div className="section" role="tabpanel" aria-label="Нужна цена">
            {pending.map((p) => {
              const v = parseNum(input[p.key] ?? '');
              return (
                <div className="row" key={p.key} style={{ flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column' }}><b style={{ fontWeight: 500 }}>{p.what}</b><span className="small muted">{p.who}{v ? ` · сумма ${fmtInt(v * p.qty)}` : ''}</span></span>
                  <input className="input" style={{ width: 130, fontSize: 17 }} inputMode="decimal" aria-label={`${p.what}: цена ${p.unit}`} placeholder={p.unit} value={input[p.key] ?? ''} onChange={(e) => setInput({ ...input, [p.key]: e.target.value })} />
                  <button className="btn primary" disabled={!v || !online} onClick={() => void run(() => api.setPrice({ kind: p.kind, refId: p.refId, unitPrice: v! }), 'Цена сохранена')}>OK</button>
                </div>
              );
            })}
            {m.loaded && !pending.length && <div className="row ok-t">Всё оценено ✔</div>}
          </div>
        )}

        {tab === 'costs' && (
          <div role="tabpanel" aria-label="Затраты" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <form className="card" style={{ margin: '0 16px', display: 'flex', flexDirection: 'column', gap: 8 }} aria-label="Добавить затрату"
              onSubmit={(e) => {
                e.preventDefault();
                const a = parseNum(cost.amount);
                if (!a) return;
                const b = batches.find((x) => x.id === cost.batch);
                void run(() => api.addCost({ batchId: b ? b.id : null, category: cost.cat, amount: a, spentOn: today(), comment: cost.comment || null }), b ? `Затрата добавлена в ${b.number}` : 'Общая затрата добавлена — делится между партиями по посаженным')
                  .then((ok) => ok && setCost({ ...cost, amount: '', comment: '' }));
              }}>
              <strong>Добавить затрату</strong>
              <div className="chips">{CATS.map((c) => <button type="button" key={c} className={`chip${cost.cat === c ? ' on' : ''}`} aria-pressed={cost.cat === c} onClick={() => setCost({ ...cost, cat: c })}>{COST_RU[c]}</button>)}</div>
              <div className="grid2">
                <label className="field"><span>Сумма, сом</span><input className="input" inputMode="decimal" value={cost.amount} onChange={(e) => setCost({ ...cost, amount: e.target.value })} /></label>
                <label className="field"><span>На что</span>
                  <select className="input text" value={cost.batch} onChange={(e) => setCost({ ...cost, batch: e.target.value })}>
                    <option value="shared">Общая — вся ферма</option>
                    {open.map((b) => <option key={b.id} value={b.id}>Только {b.number} · {b.houseName}</option>)}
                  </select>
                </label>
              </div>
              <label className="field"><span>Комментарий</span><input className="input text" value={cost.comment} onChange={(e) => setCost({ ...cost, comment: e.target.value })} /></label>
              <span className="small muted">{cost.batch === 'shared' ? 'Свет, газ, зарплата… делятся между партиями, которые идут в этот день, пропорционально посаженным цыплятам.' : 'Только для этой партии (например, подстилка в этот блок).'}</span>
              <button className="btn primary" disabled={!online}>Добавить</button>
            </form>
            <div className="section">
              {[...(m.costs ?? [])].sort((a, b) => b.spentOn.localeCompare(a.spentOn)).map((c) => (
                <div className="row" key={c.id} style={{ gap: 12 }}>
                  <span className="num small muted" style={{ width: 44 }}>{fmtDayShort(c.spentOn)}</span>
                  <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <span>{COST_RU[c.category]}{c.comment ? ` · ${c.comment}` : ''}</span>
                    <span className="small muted">{c.batchId ? `только ${batches.find((b) => b.id === c.batchId)?.number ?? 'партия'}` : 'общая · делится по посаженным'}</span>
                  </span>
                  <span className="num">{fmtInt(c.amount)}</span>
                </div>
              ))}
              {m.loaded && !m.costs?.length && <div className="row muted">Затрат пока нет</div>}
            </div>
            {!!m.unallocated && <p className="pad small warn-t" style={{ margin: 0 }}>Не распределено {fmtInt(m.unallocated)}: общие затраты в дни, когда ни одна партия не шла.</p>}
          </div>
        )}

        {tab === 'debts' && (
          <div className="section" role="tabpanel" aria-label="Долги">
            {(m.debts ?? []).filter((d) => d.debt == null || d.debt > 0).map(({ h, batch, sum: total, paid, debt }) => {
              const key = 'pay-' + h.id, v = parseNum(input[key] ?? '');
              return (
                <div className="row" key={h.id} style={{ flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column' }}>
                    <b style={{ fontWeight: 500 }}>{h.buyer} · {batch?.number ?? ''} · {fmtDayShort(h.handedOn)}</b>
                    <span className="small muted num">{fmtInt(h.kg)} кг · {total != null ? `сумма ${fmtInt(total)}, оплачено ${fmtInt(paid)}` : 'нет цены — укажите в «Нужна цена»'}</span>
                  </span>
                  {debt != null && <b className="num warn-t">{fmtInt(debt)}</b>}
                  {debt != null && <>
                    <input className="input" style={{ width: 120, fontSize: 17 }} inputMode="decimal" aria-label={`Оплата ${h.buyer}`} placeholder="оплата" value={input[key] ?? ''} onChange={(e) => setInput({ ...input, [key]: e.target.value })} />
                    <button className="btn" disabled={!v || !online} onClick={() => void run(() => api.addPayment({ handoverId: h.id, amount: v!, paidOn: today(), comment: null }), 'Оплата записана')}>Оплата</button>
                  </>}
                </div>
              );
            })}
            {m.loaded && !(m.debts ?? []).some((d) => d.debt == null || d.debt > 0) && <div className="row ok-t">Долгов нет ✔</div>}
          </div>
        )}
      </main>
    </>
  );
}
