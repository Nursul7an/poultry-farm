import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLive, useSignedIn } from '../app';
import type { FeedIssue, HouseBatchInfo, MyHouse } from '../api/types';
import { TopBar } from '../ui/parts';
import { errText } from '../ui/people';
import { fmtDayShort, fmtInt, fmtNum, parseNum } from '../ui/format';
import { expiryState, FEED_KIND_RU, fifo, useWarehouse } from '../ui/feedStock';

/**
 * «Выдать корм в блок»: from a warehouse delivery (oldest expiry first) into a block's bin.
 * The block may be empty (bins are filled before chicks arrive): the feed then joins its next batch. Works offline.
 */
export default function FeedIssueForm() {
  const { db, sync, today, session } = useSignedIn();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const blocks = useLive(() => db.myHouses.toArray().then((x) => x.sort((a, b) => a.houseName.localeCompare(b.houseName))), [db], [] as MyHouse[]);
  const running = useLive(() => db.houseBatches.toArray(), [db], [] as HouseBatchInfo[]);
  const { lots } = useWarehouse();
  const [houseId, setHouseId] = useState<string | null>(params.get('house'));
  const [lotId, setLotId] = useState<string | null>(params.get('lot'));
  const [mode, setMode] = useState<'bags' | 'kg'>('bags');
  const [qty, setQty] = useState('');
  const [on, setOn] = useState(today());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const block = blocks.find((h) => h.houseId === houseId) ?? (blocks.length === 1 ? blocks[0] : undefined);
  const batch = block ? running.find((r) => r.houseId === block.houseId) : undefined;
  const phase = batch?.feedPhase ?? 'starter';
  // Matching feed type first, then the rest; each group oldest expiry first. Expired lots are not offered.
  const usable = lots.filter((l) => l.left > 0.05 && expiryState(l, today()) !== 'expired');
  const options = [...fifo(usable.filter((l) => l.feedType === phase)), ...fifo(usable.filter((l) => l.feedType !== phase))];
  const lot = options.find((l) => l.id === lotId) ?? options[0];
  const n = parseNum(qty);
  const byBags = mode === 'bags' && !!lot?.bagKg;
  const kg = n == null || Number.isNaN(n) ? null : byBags ? n * lot!.bagKg! : n;

  async function save() {
    if (!block) { setErr('Выберите блок'); return; }
    if (!lot) { setErr('На складе нет корма для выдачи'); return; }
    if (!kg || kg <= 0) { setErr('Укажите, сколько выдать'); return; }
    if (kg > lot.left + 0.05) { setErr(`В этой поставке осталось ${fmtInt(lot.left)} кг`); return; }
    if (!on || on > today() || (batch && on < batch.placedOn)) { setErr('Проверьте дату'); return; }
    setBusy(true);
    const issue: FeedIssue = { id: crypto.randomUUID(), lotId: lot.id, houseId: block.houseId, houseBatchId: batch?.houseBatchId ?? null, issuedOn: on, kg, note: null, createdBy: session.userId };
    try { await sync.saveOp('feed_issue', issue); nav('/feed', { replace: true, state: { issued: `${fmtInt(kg)} кг → ${block.houseName}` } }); }
    catch (e) { setErr(errText(e)); setBusy(false); }
  }

  const missing = !blocks.length ? 'На ферме нет блоков, назначенных вам.' : !options.length ? 'На складе нет корма для выдачи (просроченный не предлагается). Сначала запишите поступление.' : null;

  return (
    <>
      <TopBar title={`Выдать корм${block ? ` · ${block.houseName}` : ''}`} sub={`${session.farm.name} · со склада в бункер блока`} back="/feed" />
      <main className="content" style={{ paddingBottom: 130 }}>
        {missing && (
          <div className="banner info" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>{missing}</span>
            {!options.length && <Link className="btn primary" to="/feed/lot/new">+ Поступление</Link>}
          </div>
        )}
        {!missing && (
          <section className="formrow">
            <span className="lbl">1. В какой блок</span>
            <div className="chips" role="group" aria-label="Блок">
              {blocks.map((h) => {
                const b = running.find((r) => r.houseId === h.houseId);
                return (
                  <button type="button" key={h.houseId} className={`chip${block?.houseId === h.houseId ? ' on' : ''}`} aria-pressed={block?.houseId === h.houseId} onClick={() => { setHouseId(h.houseId); setLotId(null); setErr(null); }}>
                    {h.houseName}{b ? '' : ' · пустой'}
                  </button>
                );
              })}
            </div>
            {block && !batch && <span className="small muted">{block.houseName} пустой: корм ляжет в бункер и войдёт в следующую партию этого блока.</span>}

            <span className="lbl">2. Из какой поставки</span>
            <div role="radiogroup" aria-label="Поставка" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {options.map((l, i) => {
                const st = expiryState(l, today());
                return (
                  <label key={l.id} className={`lot-option${lot?.id === l.id ? ' on' : ''}`}>
                    <input type="radio" name="lot" checked={lot?.id === l.id} onChange={() => { setLotId(l.id); setErr(null); }} style={{ marginTop: 4 }} />
                    <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                      <b style={{ fontWeight: 600 }}>{l.product ?? FEED_KIND_RU[l.feedType]} <span className={`kind-chip kind-${l.feedType}`}>{FEED_KIND_RU[l.feedType]}</span></b>
                      <span className="small num">
                        <span className="muted">Осталось {fmtInt(l.left)} кг · {l.storage ?? 'место не указано'} · </span>
                        <span className={st === 'soon' ? 'warn-t' : 'muted'}>{l.expiresOn ? `годен до ${fmtDayShort(l.expiresOn)}` : 'срок не указан'}</span>
                      </span>
                      {i === 0 && <span className="small ok-t">Выдавать первым{batch && l.feedType === phase ? ` · подходит к рациону «${FEED_KIND_RU[phase]}»` : ''}</span>}
                      {batch && l.feedType !== phase && <span className="small warn-t">Блок на рационе «{FEED_KIND_RU[phase]}»</span>}
                    </span>
                  </label>
                );
              })}
            </div>

            <span className="lbl">3. Сколько</span>
            <div className="seg" role="group" aria-label="Как считать">
              <button type="button" className={byBags ? 'on' : ''} aria-pressed={byBags} disabled={!lot?.bagKg} onClick={() => setMode('bags')}>Мешками{lot?.bagKg ? ` по ${fmtNum(lot.bagKg, 0)} кг` : ''}</button>
              <button type="button" className={!byBags ? 'on' : ''} aria-pressed={!byBags} onClick={() => setMode('kg')}>Килограммами</button>
            </div>
            <div className="grid2">
              <label className="field"><span>{byBags ? 'Мешков' : 'Кг'}</span><input className="input" inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} /></label>
              <label className="field"><span>Дата</span><input className="input text" type="date" max={today()} value={on} onChange={(e) => setOn(e.target.value)} /></label>
            </div>
            <span className="num" aria-live="polite">{kg ? <>Выдать: <b>{fmtInt(kg)} кг</b>{lot ? ` · на складе останется ${fmtInt(Math.max(0, lot.left - kg))} кг` : ''}</> : <span className="muted">Выдать: —</span>}</span>
            {err && <div className="err-text" role="alert">{err}</div>}
          </section>
        )}
      </main>
      {!missing && (
        <div className="sticky-save">
          <button className="btn primary big block" disabled={busy} onClick={() => void save()}>
            {!block ? 'Выберите блок' : `Выдать${kg ? ` ${fmtInt(kg)} кг` : ''} в ${block.houseName}`}
          </button>
        </div>
      )}
    </>
  );
}
