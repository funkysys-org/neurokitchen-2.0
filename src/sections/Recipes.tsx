import { useState, useEffect, useCallback } from 'react';
import { BookOpen, Users, ChevronLeft, ChevronDown, ChevronUp, ShoppingCart } from 'lucide-react';
import { grocyGet, grocyPost } from '../api/client';
import { GrocyRecipe, GrocyRecipePosition, GrocyProduct } from '../api/types';
import { SkeletonCard } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { ErrorMessage } from '../components/ErrorMessage';
import { useLocale } from '../i18n';

export function Recipes() {
  const { t } = useLocale();
  const [recipes, setRecipes] = useState<GrocyRecipe[]>([]);
  const [products, setProducts] = useState<GrocyProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GrocyRecipe | null>(null);
  const [positions, setPositions] = useState<GrocyRecipePosition[]>([]);
  const [posLoading, setPosLoading] = useState(false);
  const [servings, setServings] = useState(1);
  const [search, setSearch] = useState('');
  const [showInstructions, setShowInstructions] = useState(false);

  const fetchRecipes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [recipesData, productsData] = await Promise.all([
        grocyGet<GrocyRecipe[]>('objects/recipes'),
        grocyGet<GrocyProduct[]>('objects/products'),
      ]);
      setRecipes(recipesData);
      setProducts(productsData);
    } catch {
      setError(t.recipes_error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRecipes(); }, [fetchRecipes]);

  const openRecipe = async (recipe: GrocyRecipe) => {
    setSelected(recipe);
    setServings(recipe.base_servings ?? 1);
    setShowInstructions(false);
    setPosLoading(true);
    try {
      const all = await grocyGet<GrocyRecipePosition[]>('objects/recipes_pos');
      const pos = all.filter(p => p.recipe_id === recipe.id).map(p => ({
        ...p,
        product: products.find(pr => pr.id === p.product_id),
      }));
      setPositions(pos);
    } catch {
      setPositions([]);
    } finally {
      setPosLoading(false);
    }
  };

  const addToShoppingList = async () => {
    if (!selected) return;
    try {
      await grocyPost(`recipes/${selected.id}/add-not-fulfilled-products-to-shoppinglist`, {
        servings,
      });
    } catch {
      // silently fail
    }
  };

  const filtered = recipes.filter(r => r.name.toLowerCase().includes(search.toLowerCase()));
  const baseServings = selected?.base_servings ?? 1;
  const multiplier = servings / baseServings;

  if (loading) return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
    </div>
  );

  if (error) return <ErrorMessage message={error} onRetry={fetchRecipes} />;

  if (selected) {
    return (
      <div className="animate-fade-in space-y-5">
        <button onClick={() => setSelected(null)} className="btn-ghost">
          <ChevronLeft className="w-4 h-4" />
          {t.recipes_back}
        </button>

        <div className="card p-6">
          <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 mb-6">
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-semibold text-gray-800 mb-1">{selected.name}</h2>
              {selected.description && (
                <p className="text-sm text-gray-500 leading-relaxed max-w-2xl"
                  dangerouslySetInnerHTML={{ __html: selected.description }}
                />
              )}
            </div>
            <div className="flex items-center gap-2 bg-surface-50 rounded-xl px-3 py-2 border border-surface-200 self-start flex-shrink-0">
              <Users className="w-4 h-4 text-gray-400" />
              <button
                onClick={() => setServings(s => Math.max(1, s - 1))}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-200 text-gray-500 transition-colors font-medium"
              >
                −
              </button>
              <span className="w-6 text-center font-semibold text-gray-700 text-sm">{servings}</span>
              <button
                onClick={() => setServings(s => s + 1)}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-200 text-gray-500 transition-colors font-medium"
              >
                +
              </button>
              <span className="text-xs text-gray-400 ml-1">{t.recipes_servings}</span>
            </div>
          </div>

          {/* Ingredients */}
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">{t.recipes_ingredients}</h3>
          {posLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-surface-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : positions.length === 0 ? (
            <p className="text-sm text-gray-400 py-4">{t.recipes_no_ingredients}</p>
          ) : (
            <div className="space-y-1.5 mb-6">
              {positions.map(pos => {
                const scaled = pos.amount * multiplier;
                const hasEnough = pos.stock_amount !== undefined && pos.stock_amount >= scaled;
                return (
                  <div key={pos.id} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-50 transition-colors">
                    <div className={`w-2 h-2 rounded-full flex-shrink-0 ${pos.stock_amount !== undefined ? (hasEnough ? 'bg-success-400' : 'bg-warning-400') : 'bg-surface-300'}`} />
                    <span className="text-sm text-gray-700 flex-1">{pos.product?.name ?? `Product #${pos.product_id}`}</span>
                    {pos.note && <span className="text-xs text-gray-400 italic">{pos.note}</span>}
                    <span className="text-sm font-medium text-gray-500 text-right min-w-16">
                      {scaled % 1 === 0 ? scaled : scaled.toFixed(1)}
                      {' '}{pos.quantity_unit?.name ?? ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Instructions */}
          {selected.description && (
            <div className="border-t border-surface-100 pt-4">
              <button
                onClick={() => setShowInstructions(s => !s)}
                className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-800 transition-colors"
              >
                {showInstructions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {showInstructions ? t.recipes_hide_instructions : t.recipes_show_instructions}
              </button>
              {showInstructions && (
                <div
                  className="mt-3 text-sm text-gray-600 leading-relaxed prose-chat"
                  dangerouslySetInnerHTML={{ __html: selected.description }}
                />
              )}
            </div>
          )}

          {/* Actions */}
          <div className="border-t border-surface-100 pt-4 mt-4 flex gap-3 flex-wrap">
            <button onClick={addToShoppingList} className="btn-secondary flex-1 sm:flex-none justify-center">
              <ShoppingCart className="w-4 h-4" />
              {t.recipes_add_to_shopping}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="relative">
        <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t.recipes_search_placeholder}
          className="input pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={t.recipes_empty_title}
          description={t.recipes_empty_description}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(recipe => (
            <button
              key={recipe.id}
              onClick={() => openRecipe(recipe)}
              className="card p-5 text-left hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 group"
            >
              <div className="flex items-start gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0 group-hover:bg-primary-100 transition-colors">
                  <BookOpen className="w-5 h-5 text-primary-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-gray-800 text-sm leading-tight truncate">{recipe.name}</h3>
                  {recipe.base_servings && (
                    <div className="flex items-center gap-1 mt-1">
                      <Users className="w-3 h-3 text-gray-400" />
                      <span className="text-xs text-gray-400">{recipe.base_servings} {t.recipes_servings}</span>
                    </div>
                  )}
                </div>
              </div>
              {recipe.description && (
                <p
                  className="text-xs text-gray-500 leading-relaxed line-clamp-2"
                  dangerouslySetInnerHTML={{ __html: recipe.description.replace(/<[^>]*>/g, '') }}
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
