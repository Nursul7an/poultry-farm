/** Profit-and-loss statement of a batch (director): revenue − cost of each item = profit, then per kg and per bird. */
import { Link } from 'react-router-dom';
import type { Pnl } from './money';
import { fmtInt, fmtNum } from './format';

const som = (v: number) => `${v < 0 ? '−' : ''}${fmtInt(Math.abs(v))}`;
const pct = (v: number | null) => (v == null ? '—' : `${fmtNum(v)}%`);

export function PnlStatement({ p, title = 'Финансовый результат' }: { p: Pnl; title?: string }) {
  const line = (label: string, value: number, opts: { indent?: boolean; strong?: boolean; tone?: 'ok' | 'bad' | 'muted'; note?: string } = {}) => (
    <div className={`pnl-row${opts.strong ? ' strong' : ''}${opts.indent ? ' indent' : ''}`}>
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{label}{opts.note && <span className="small muted">{opts.note}</span>}</span>
      <span className={`num ${opts.tone === 'ok' ? 'ok-t' : opts.tone === 'bad' ? 'bad-t' : opts.tone === 'muted' ? 'muted' : ''}`}>{som(value)}</span>
      <span className="small muted num pnl-share">{p.cost && opts.indent ? `${Math.round((value / p.cost) * 100)}%` : ''}</span>
    </div>
  );
  return (
    <section className="pnl" aria-label={title}>
      <h2 className="pad" style={{ margin: 0, fontSize: 17 }}>{title}</h2>
      <div className="pnl-card">
        {line('Выручка', p.revenue, { strong: true, note: p.kg ? `${fmtInt(p.birdsSold)} гол · ${fmtInt(p.kg)} кг × ${fmtNum(p.pricePerKg ?? 0)} сом/кг` : 'продажи нет' })}
        <div className="pnl-sep">Себестоимость</div>
        {line('Цыплята', p.chicks, { indent: true })}
        {line('Корм', p.feed, { indent: true })}
        {line('Ветпрепараты', p.medicine, { indent: true })}
        {line('Прочие затраты партии', p.other, { indent: true })}
        {line('Доля общих затрат фермы', p.shared, { indent: true, note: 'газ, свет, зарплата… по посаженным головам' })}
        {line('Итого себестоимость', p.cost, { strong: true })}
        <div className="pnl-total">
          <span style={{ flex: 1 }}>Прибыль</span>
          <span className={`num ${!p.revenue ? 'muted' : p.profit < 0 ? 'bad-t' : 'ok-t'}`}>{p.revenue ? som(p.profit) : '—'}</span>
        </div>
      </div>
      <div className="grid3 pad">
        <div className="tile"><div className="l">Цена продажи, кг</div><div className="v">{p.pricePerKg != null ? fmtNum(p.pricePerKg) : '—'}</div></div>
        <div className="tile"><div className="l">Себестоимость, кг</div><div className="v">{p.costPerKg != null ? fmtNum(p.costPerKg) : '—'}</div></div>
        <div className="tile"><div className="l">Прибыль, кг</div><div className={`v ${p.profitPerKg != null && p.profitPerKg < 0 ? 'bad-t' : ''}`}>{p.profitPerKg != null ? fmtNum(p.profitPerKg) : '—'}</div></div>
        <div className="tile"><div className="l">Рентабельность</div><div className="v">{p.revenue ? pct(p.roiPct) : '—'}</div><div className="small muted">прибыль / затраты</div></div>
        <div className="tile"><div className="l">Маржа</div><div className="v">{pct(p.marginPct)}</div><div className="small muted">прибыль / выручка</div></div>
        <div className="tile"><div className="l">Затраты на голову</div><div className="v">{p.costPerBird != null ? fmtInt(p.costPerBird) : '—'}</div><div className="small muted">посаженную</div></div>
      </div>
      {p.unpriced > 0 && <div className="banner warn">Без цены: {p.unpriced} — себестоимость занижена. <Link to="/money?tab=prices">Указать цены →</Link></div>}
      {p.owed > 0 && <div className="banner info">Покупатели должны {fmtInt(p.owed)} сом. <Link to="/money?tab=debts">Долги →</Link></div>}
    </section>
  );
}
