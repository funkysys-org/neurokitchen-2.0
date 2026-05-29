import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, ShoppingCart, Check } from 'lucide-react';
import { grocyGet, grocyPost, grocyDelete, grocyPut } from '../api/client';
import { GrocyShoppingList, GrocyShoppingListItem, GrocyProduct } from '../api/types';
import { SkeletonRow } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { ErrorMessage } from '../components/ErrorMessage';
import { useLocale } from '../i18n';

export function ShoppingLists() {
  const { t } = useLocale();
  const [lists, setLists] = useState<GrocyShoppingList[]>([]);
  const [activeListId, setActiveListId] = useState<number | null>(null);
  const [items, setItems] = useState<GrocyShoppingListItem[]>([]);
  const [products, setProducts] = useState<GrocyProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addNote, setAddNote] = useState('');
  const [addAmount, setAddAmount] = useState('1');
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const fetchLists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listsData, productsData] = await Promise.all([
        grocyGet<GrocyShoppingList[]>('objects/shopping_lists'),
        grocyGet<GrocyProduct[]>('objects/products'),
      ]);
      setLists(listsData);
      setProducts(productsData);
      if (listsData.length > 0 && activeListId === null) {
        setActiveListId(listsData[0].id);
      }
    } catch {
      setError(t.shopping_error);
    } finally {
      setLoading(false);
    }
  }, [activeListId]);

  const fetchItems = useCallback(async (listId: number) => {
    setItemsLoading(true);
    try {
      const all = await grocyGet<GrocyShoppingListItem[]>('objects/shopping_list');
      const filtered = all.filter(i => i.shopping_list_id === listId);
      const enriched = filtered.map(item => ({
        ...item,
        product: products.find(p => p.id === item.product_id),
      }));
      setItems(enriched);
    } catch {
      setItems([]);
    } finally {
      setItemsLoading(false);
    }
  }, [products]);

  useEffect(() => { fetchLists(); }, []);

  useEffect(() => {
    if (activeListId !== null && products.length > 0) {
      fetchItems(activeListId);
    }
  }, [activeListId, products]);

  const toggleDone = async (item: GrocyShoppingListItem) => {
    const newDone = item.done === 1 ? 0 : 1;
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, done: newDone } : i));
    await grocyPut(`objects/shopping_list/${item.id}`, { ...item, done: newDone });
  };

  const deleteItem = async (id: number) => {
    setItems(prev => prev.filter(i => i.id !== id));
    await grocyDelete(`objects/shopping_list/${id}`);
  };

  const addItem = async () => {
    if (!activeListId || !addNote.trim() && !selectedProductId) return;
    setAdding(true);
    try {
      await grocyPost('objects/shopping_list', {
        shopping_list_id: activeListId,
        product_id: selectedProductId || undefined,
        note: !selectedProductId ? addNote : undefined,
        amount: parseFloat(addAmount) || 1,
        done: 0,
      });
      setAddNote('');
      setAddAmount('1');
      setSelectedProductId(null);
      setProductSearch('');
      await fetchItems(activeListId);
    } finally {
      setAdding(false);
    }
  };

  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(productSearch.toLowerCase())
  ).slice(0, 8);

  const done = items.filter(i => i.done === 1);
  const pending = items.filter(i => i.done === 0);

  if (loading) return (
    <div className="card">
      {Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}
    </div>
  );

  if (error) return <ErrorMessage message={error} onRetry={fetchLists} />;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* List tabs */}
      {lists.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {lists.map(list => (
            <button
              key={list.id}
              onClick={() => setActiveListId(list.id)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors duration-150 ${
                activeListId === list.id
                  ? 'bg-primary-600 text-white'
                  : 'bg-white border border-surface-200 text-gray-600 hover:bg-surface-50'
              }`}
            >
              {list.name}
            </button>
          ))}
        </div>
      )}

      {/* Add item */}
      <div className="card p-4">
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">{t.shopping_add_heading}</h3>
        <div className="flex flex-col gap-2">
          <div className="relative">
            <input
              type="text"
              value={productSearch || addNote}
              onChange={e => {
                const val = e.target.value;
                setProductSearch(val);
                setAddNote(val);
                if (!val) setSelectedProductId(null);
              }}
              placeholder={t.shopping_item_placeholder}
              className="input"
            />
            {productSearch && filteredProducts.length > 0 && !selectedProductId && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-surface-200 rounded-lg shadow-lg z-10 overflow-hidden">
                {filteredProducts.map(p => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedProductId(p.id);
                      setProductSearch(p.name);
                      setAddNote('');
                    }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-surface-50 transition-colors border-b border-surface-100 last:border-0"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              value={addAmount}
              onChange={e => setAddAmount(e.target.value)}
              min="0.01"
              step="0.5"
              placeholder={t.shopping_qty_placeholder}
              className="input w-24"
            />
            <button
              onClick={addItem}
              disabled={adding || (!addNote.trim() && !selectedProductId)}
              className="btn-primary flex-1 justify-center"
            >
              <Plus className="w-4 h-4" />
              {t.shopping_add_btn}
            </button>
          </div>
        </div>
      </div>

      {/* Items list */}
      <div className="card overflow-hidden">
        {itemsLoading ? (
          Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
        ) : items.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={t.shopping_empty_title}
            description={t.shopping_empty_description}
          />
        ) : (
          <>
            {/* Pending items */}
            {pending.length > 0 && (
              <div>
                <div className="px-4 py-2 bg-surface-50 border-b border-surface-100">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {t.shopping_to_get(pending.length)}
                  </span>
                </div>
                {pending.map(item => (
                  <ItemRow key={item.id} item={item} onToggle={toggleDone} onDelete={deleteItem} />
                ))}
              </div>
            )}

            {/* Done items */}
            {done.length > 0 && (
              <div>
                <div className="px-4 py-2 bg-surface-50 border-b border-surface-100">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {t.shopping_done(done.length)}
                  </span>
                </div>
                {done.map(item => (
                  <ItemRow key={item.id} item={item} onToggle={toggleDone} onDelete={deleteItem} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ItemRow({
  item,
  onToggle,
  onDelete,
}: {
  item: GrocyShoppingListItem;
  onToggle: (i: GrocyShoppingListItem) => void;
  onDelete: (id: number) => void;
}) {
  const label = item.product?.name || item.note || 'Unknown item';
  const isDone = item.done === 1;

  return (
    <div className={`flex items-center gap-3 px-4 py-3 border-b border-surface-100 last:border-0 group transition-colors hover:bg-surface-50 ${isDone ? 'opacity-60' : ''}`}>
      <button
        onClick={() => onToggle(item)}
        className={`w-5 h-5 rounded flex-shrink-0 border-2 flex items-center justify-center transition-all duration-150 ${
          isDone
            ? 'bg-success-500 border-success-500'
            : 'border-surface-300 hover:border-primary-400'
        }`}
      >
        {isDone && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
      </button>

      <span className={`flex-1 text-sm ${isDone ? 'line-through text-gray-400' : 'text-gray-700'}`}>
        {label}
      </span>

      <span className="text-xs text-gray-400 min-w-[3rem] text-right">
        {item.amount % 1 === 0 ? item.amount : item.amount.toFixed(1)}
        {item.quantity_unit?.name ? ` ${item.quantity_unit.name}` : ''}
      </span>

      <button
        onClick={() => onDelete(item.id)}
        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1.5 md:p-1 rounded-lg hover:bg-danger-50 hover:text-danger-500 transition-all duration-150 text-gray-300"
      >
        <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
      </button>
    </div>
  );
}
