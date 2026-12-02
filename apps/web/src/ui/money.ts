/** The farm's money, per batch: one load, used by «Финансы», a batch's page and «История партий» (director only). */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { batchMoney, splitSharedCosts, type CostCategory } from '@farm/core';
import { useOnline, useSignedIn } from '../app';
import type { BatchRow, Cost, OpsBundle, Payment, Price } from '../api/types';
import { errText } from './people';

export interface Pnl {
  revenue: number; cost: number; profit: number;
  chicks: number; feed: number; medicine: number; other: number; shared: number;
  kg: number; birdsSold: number; placed: number;
  pricePerKg: number | null; costPerKg: number | null; profitPerKg: number | null;
  costPerBird: number | null; marginPct: number | null; roiPct: number | null; owed: number; unpriced: number;
}
export type BatchMoney = ReturnType<typeof batchMoney> & { sharedShare: number; ownCosts: Cost[]; pnl: Pnl };

/** Profit-and-loss view of a batch: direct costs (chicks, feed, medicine), other own costs, share of shared costs. */
export function toPnl(m: ReturnType<typeof batchMoney>, ownCosts: number, sharedShare: number, kg: number, birdsSold: number, placed: number): Pnl {
  const chicks = m.byCategory.chicks ?? 0, feed = m.byCategory.feed ?? 0, medicine = m.byCategory.medicine ?? 0;
  return {
    revenue: m.revenue, cost: m.totalCost, profit: m.profit, chicks, feed, medicine, other: ownCosts, shared: sharedShare, kg, birdsSold, placed,
    pricePerKg: kg ? m.revenue / kg : null, costPerKg: kg ? m.totalCost / kg : null, profitPerKg: kg ? m.profit / kg : null,
    costPerBird: placed ? m.totalCost / placed : null, marginPct: m.revenue ? (m.profit / m.revenue) * 100 : null, roiPct: m.totalCost ? (m.profit / m.totalCost) * 100 : null,
    owed: m.owed, unpriced: m.unpriced,
  };
}

export function useFarmMoney() {
  const { api } = useSignedIn();
  const online = useOnline();
  const [state, setState] = useState<{ batches: BatchRow[]; prices: Price[]; costs: Cost[]; payments: Payment[]; ops: OpsBundle } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [batches, prices, costs, payments] = await Promise.all([api.batches(), api.prices(), api.costs(), api.payments()]);
      const ops = await api.ops(batches.map((b) => b.houseBatchId));
      setState({ batches, prices, costs, payments, ops }); setError(null);
    } catch (e) { setError(errText(e)); }
  }, [api]);
  useEffect(() => { void load(); }, [load, online]);

  const derived = useMemo(() => {
    if (!state) return null;
    const { batches, prices, costs, payments, ops } = state;
    const price = (kind: Price['kind'], id: string) => prices.find((p) => p.kind === kind && p.refId === id)?.unitPrice ?? null;
    const paidFor = (id: string) => payments.filter((p) => p.handoverId === id).reduce((a, p) => a + p.amount, 0);
    const split = splitSharedCosts(costs.filter((c) => c.batchId == null), batches.map((b) => ({ id: b.id, placed: b.placed, from: b.placedOn, to: b.closedAt })));
    const byBatch = new Map<string, BatchMoney>();
    for (const b of batches) {
      const hb = b.houseBatchId;
      const feed = ops.feed.filter((f) => f.houseBatchId === hb), issues = ops.issues.filter((i) => i.houseBatchId === hb);
      const treatments = ops.health.filter((e) => e.houseBatchId === hb && e.kind === 'treatment'), sales = ops.handovers.filter((h) => h.houseBatchId === hb);
      const ownCosts = costs.filter((c) => c.batchId === b.id);
      const shares = split.shares.get(b.id) ?? [];
      const m = batchMoney({
        chicks: [{ waybill: b.waybill, price: price('chick', b.id) }],
        feed: [...feed.map((f) => ({ tonnes: f.tonnes, pricePerT: price('feed', f.id) })), ...issues.map((i) => ({ tonnes: i.kg / 1000, pricePerT: price('feed', i.lotId) }))],
        medicine: treatments.map((t) => ({ price: price('medicine', t.id) })),
        costs: [...ownCosts.map((c) => ({ category: c.category, amount: c.amount })), ...shares.map((s) => ({ category: s.cost.category as CostCategory, amount: s.amount }))],
        sales: sales.map((h) => ({ kg: h.kg, pricePerKg: price('sale', h.id), paid: paidFor(h.id) })),
        placed: b.placed,
      });
      const sharedShare = shares.reduce((a, s) => a + s.amount, 0);
      const kg = sales.reduce((a, h) => a + h.kg, 0), birdsSold = sales.reduce((a, h) => a + h.birds, 0);
      byBatch.set(b.id, { ...m, sharedShare, ownCosts, pnl: toPnl(m, ownCosts.reduce((a, c) => a + c.amount, 0), sharedShare, kg, birdsSold, b.placed) });
    }
    const debts = ops.handovers.map((h) => {
      const pr = price('sale', h.id), sum = pr != null ? pr * h.kg : null, paid = paidFor(h.id);
      return { h, batch: batches.find((b) => b.houseBatchId === h.houseBatchId), sum, paid, debt: sum != null ? sum - paid : null };
    });
    return { price, paidFor, byBatch, unallocated: split.unallocated, debts };
  }, [state]);

  return { ...state, ...derived, error, reload: load, loaded: !!state };
}
