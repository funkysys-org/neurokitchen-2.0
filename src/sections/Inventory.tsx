import { useState, useEffect, useCallback } from 'react';
import { Package, Search, Plus, Minus, AlertTriangle, Clock } from 'lucide-react';
import { grocyGet, grocyPost } from '../api/client';
import { GrocyStockEntry } from '../api/types';
import { SkeletonRow } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { ErrorMessage } from '../components/ErrorMessage';
import { useLocale } from '../i18n';

type SortKey = 'name' | 'amount' | 'best_before_date';

function daysUntil(dateStr?: string): number | null {
  if (!dateStr || dateStr === '2999-12-31') return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function Inventory() {
  const { t } = useLocale();
  const [stock, setStock] = useState<GrocyStockEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [actionProductId, setActionProductId] = useState<number | null>(null);
  const [actionType, setActionType] = useState<'add' | 'consume' | null>(null);
  const [actionAmount, setActionAmount] = useState('1');

  const fetchStock = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await grocyGet<GrocyStockEntry[]>('stock');
      setStock(data);
    } catch {
      setError(t.inventory_error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStock(); }, [fetchStock]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(a => !a);
    else { setSortKey(key); setSortAsc(true); }
  };

  const handleAction = async () => {
    if (!actionProductId || !actionType) return;
    try {
      await grocyPost(`stock/products/${actionProductId}/${actionType}`, {
        amount: parseFloat(actionAmount) || 1,
      });
      setActionProductId(null);
      setActionType(null);
      setActionAmount('1');
      await fetchStock();
    } catch {
      // keep dialog open on error
    }
  };

  const filtered = stock
    .filter(s => s.product?.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = (a.product?.name || '').localeCompare(b.product?.name || '');
      else if (sortKey === 'amount') cmp = a.amount - b.amount;
      else if (sortKey === 'best_before_date') {
        const da = daysUntil(a.best_before_date) ?? 9999;
        const db = daysUntil(b.best_before_date) ?? 9999;
        cmp = da - db;
      }
      return sortAsc ? cmp : -cmp;
    });

  const SortIcon = ({ col }: { col: SortKey }) => (
    <span className={`ml-1 text-xs ${sortKey === col ? 'text-primary-500' : 'text-gray-300'}`}>
      {sortKey === col ? (sortAsc ? '↑' : '↓') : '↕'}
    </span>
  );

  if (loading) return (
    <div className="card">
      {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
    </div>
  );

  if (error) return <ErrorMessage message={error} onRetry={fetchStock} />;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t.inventory_search_placeholder}
          className="input pl-9"
        />
      </div>

      {/* Summary badges */}
      <div className="flex gap-3 flex-wrap">
        <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-surface-200 rounded-lg text-sm">
          <span className="font-semibold text-gray-700">{stock.length}</span>
          <span className="text-gray-400">{t.inventory_products}</span>
        </div>
        {stock.filter(s => (s.product?.min_stock_amount ?? 0) > 0 && s.amount < (s.product?.min_stock_amount ?? 0)).length > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-warning-50 border border-warning-100 rounded-lg text-sm">
            <AlertTriangle className="w-3.5 h-3.5 text-warning-600" />
            <span className="font-semibold text-warning-700">
              {stock.filter(s => (s.product?.min_stock_amount ?? 0) > 0 && s.amount < (s.product?.min_stock_amount ?? 0)).length}
            </span>
            <span className="text-warning-600">{t.inventory_below_min}</span>
          </div>
        )}
        {stock.filter(s => { const d = daysUntil(s.best_before_date); return d !== null && d <= 7; }).length > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-danger-50 border border-danger-100 rounded-lg text-sm">
            <Clock className="w-3.5 h-3.5 text-danger-600" />
            <span className="font-semibold text-danger-700">
              {stock.filter(s => { const d = daysUntil(s.best_before_date); return d !== null && d <= 7; }).length}
            </span>
            <span className="text-danger-600">{t.inventory_expiring_soon}</span>
          </div>
        )}
      </div>

      {/* Sort controls (mobile) */}
      <div className="flex gap-2 md:hidden flex-wrap">
        {(['name', 'amount', 'best_before_date'] as SortKey[]).map(key => (
          <button
            key={key}
            onClick={() => handleSort(key)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              sortKey === key
                ? 'bg-primary-600 text-white border-primary-600'
                : 'bg-white border-surface-200 text-gray-500'
            }`}
          >
            {key === 'name' ? t.inventory_sort_name : key === 'amount' ? t.inventory_sort_stock : t.inventory_sort_expiry}
            {sortKey === key && <span className="ml-1">{sortAsc ? '↑' : '↓'}</span>}
          </button>
        ))}
      </div>

      {/* Desktop Table / Mobile Cards */}
      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={Package} title={t.inventory_empty_title} description={t.inventory_empty_description} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 bg-surface-50">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      <button onClick={() => handleSort('name')} className="hover:text-gray-600 transition-colors">
                        {t.inventory_col_product} <SortIcon col="name" />
                      </button>
                    </th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      <button onClick={() => handleSort('amount')} className="hover:text-gray-600 transition-colors">
                        {t.inventory_col_in_stock} <SortIcon col="amount" />
                      </button>
                    </th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      <button onClick={() => handleSort('best_before_date')} className="hover:text-gray-600 transition-colors">
                        {t.inventory_col_best_before} <SortIcon col="best_before_date" />
                      </button>
                    </th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(entry => {
                    const days = daysUntil(entry.best_before_date);
                    const belowMin = (entry.product?.min_stock_amount ?? 0) > 0 && entry.amount < (entry.product?.min_stock_amount ?? 0);
                    const expiringSoon = days !== null && days <= 7;
                    const expired = days !== null && days < 0;
                    return (
                      <tr key={entry.product_id} className="border-b border-surface-100 last:border-0 hover:bg-surface-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-700">{entry.product?.name ?? `Product #${entry.product_id}`}</span>
                            {belowMin && <span className="badge-warning">{t.inventory_badge_low}</span>}
                            {expired && <span className="badge-danger">{t.inventory_badge_expired}</span>}
                            {!expired && expiringSoon && <span className="badge-warning">{t.inventory_badge_expiring}</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-medium ${belowMin ? 'text-warning-600' : 'text-gray-700'}`}>
                            {entry.amount % 1 === 0 ? entry.amount : entry.amount.toFixed(2)}
                          </span>
                          <span className="text-gray-400 ml-1">
                            {entry.quantity_unit_stock?.name_plural ?? entry.quantity_unit_stock?.name ?? ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {days === null ? (
                            <span className="text-gray-300">—</span>
                          ) : (
                            <span className={expired ? 'text-danger-600' : expiringSoon ? 'text-warning-600' : 'text-gray-500'}>
                              {expired ? t.inventory_date_expired(Math.abs(days)) : days === 0 ? t.inventory_date_today : t.inventory_date_expires(days)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            <button
                              onClick={() => { setActionProductId(entry.product_id); setActionType('add'); }}
                              className="p-1.5 rounded-lg hover:bg-success-50 hover:text-success-600 text-gray-400 transition-colors"
                              title="Add stock"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => { setActionProductId(entry.product_id); setActionType('consume'); }}
                              className="p-1.5 rounded-lg hover:bg-danger-50 hover:text-danger-600 text-gray-400 transition-colors"
                              title="Consume"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-surface-100">
              {filtered.map(entry => {
                const days = daysUntil(entry.best_before_date);
                const belowMin = (entry.product?.min_stock_amount ?? 0) > 0 && entry.amount < (entry.product?.min_stock_amount ?? 0);
                const expiringSoon = days !== null && days <= 7;
                const expired = days !== null && days < 0;
                return (
                  <div key={entry.product_id} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-gray-700 text-sm">{entry.product?.name ?? `Product #${entry.product_id}`}</span>
                        {belowMin && <span className="badge-warning">{t.inventory_badge_low_mobile}</span>}
                        {expired && <span className="badge-danger">{t.inventory_badge_expired}</span>}
                        {!expired && expiringSoon && <span className="badge-warning">{t.inventory_badge_expiring}</span>}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className={`text-sm ${belowMin ? 'text-warning-600' : 'text-gray-500'}`}>
                          {entry.amount % 1 === 0 ? entry.amount : entry.amount.toFixed(2)}
                          {' '}{entry.quantity_unit_stock?.name_plural ?? entry.quantity_unit_stock?.name ?? ''}
                        </span>
                        {days !== null && (
                          <span className={`text-xs ${expired ? 'text-danger-600' : expiringSoon ? 'text-warning-600' : 'text-gray-400'}`}>
                            {expired ? t.inventory_date_expired(Math.abs(days)) : days === 0 ? t.inventory_date_today : t.inventory_date_expires(days)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => { setActionProductId(entry.product_id); setActionType('add'); }}
                        className="p-2 rounded-xl bg-success-50 text-success-600 active:bg-success-100 transition-colors"
                        title="Add stock"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { setActionProductId(entry.product_id); setActionType('consume'); }}
                        className="p-2 rounded-xl bg-danger-50 text-danger-500 active:bg-danger-100 transition-colors"
                        title="Consume"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Action modal */}
      {actionProductId !== null && actionType && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { setActionProductId(null); setActionType(null); }}>
          <div className="card p-6 w-full max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <h3 className="font-semibold text-gray-800 mb-1">
              {actionType === 'add' ? t.inventory_modal_add : t.inventory_modal_consume}
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              {stock.find(s => s.product_id === actionProductId)?.product?.name}
            </p>
            <input
              type="number"
              value={actionAmount}
              onChange={e => setActionAmount(e.target.value)}
              min="0.01"
              step="0.5"
              className="input mb-4"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setActionProductId(null); setActionType(null); }} className="btn-secondary">{t.inventory_btn_cancel}</button>
              <button onClick={handleAction} className={actionType === 'add' ? 'btn-primary' : 'btn-danger'}>
                {actionType === 'add' ? t.inventory_btn_add : t.inventory_btn_consume}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
