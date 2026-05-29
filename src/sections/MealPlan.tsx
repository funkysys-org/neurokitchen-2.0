import { useState, useEffect, useCallback } from 'react';
import { CalendarDays, Plus, X, ChevronLeft, ChevronRight, ShoppingCart, UtensilsCrossed } from 'lucide-react';
import { grocyGet, grocyPost, grocyDelete } from '../api/client';
import { GrocyMealPlanItem, GrocyRecipe } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { ErrorMessage } from '../components/ErrorMessage';
import { useLocale } from '../i18n';

function normalizeDay(day: string | undefined): string {
  if (!day) return '';
  return day.split('T')[0].split(' ')[0].split('#')[0];
}

function getWeekDates(offset: number): string[] {
  const now = new Date();
  const day = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d.toISOString().split('T')[0];
  });
}

// Recognise both English and Italian stored values so existing Grocy data keeps working
const ENGLISH_MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner'];
const MEAL_TYPE_MAP: Record<string, string> = {
  breakfast: 'Breakfast', colazione: 'Breakfast',
  lunch: 'Lunch', pranzo: 'Lunch',
  dinner: 'Dinner', supper: 'Dinner', cena: 'Dinner',
};

function getMealTypeKey(note: string | undefined): string | null {
  if (!note) return null;
  const lower = note.toLowerCase();
  for (const [prefix, key] of Object.entries(MEAL_TYPE_MAP)) {
    if (lower.startsWith(prefix)) return key;
  }
  return null;
}

export function MealPlan() {
  const { t } = useLocale();
  const DAYS = t.mealplan_days;
  const MEAL_TYPES = t.mealplan_meal_types;

  const [weekOffset, setWeekOffset] = useState(0);
  const [mealPlan, setMealPlan] = useState<GrocyMealPlanItem[]>([]);
  const [recipes, setRecipes] = useState<GrocyRecipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addSlot, setAddSlot] = useState<{ day: string; type: string; typeKey: string } | null>(null);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [noteText, setNoteText] = useState('');
  const [addServings, setAddServings] = useState(2);

  const weekDates = getWeekDates(weekOffset);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planData, recipesData] = await Promise.all([
        grocyGet<GrocyMealPlanItem[]>('objects/meal_plan'),
        grocyGet<GrocyRecipe[]>('objects/recipes'),
      ]);
      const enriched = planData.map(item => ({
        ...item,
        recipe: recipesData.find(r => r.id === item.recipe_id),
      }));
      setMealPlan(enriched);
      setRecipes(recipesData);
    } catch {
      setError(t.mealplan_error);
    } finally {
      setLoading(false);
    }
  }, [t.mealplan_error]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Map English canonical key → current locale's display label
  const mealTypeDisplay = (key: string): string => {
    const idx = ENGLISH_MEAL_TYPES.indexOf(key);
    return idx >= 0 ? MEAL_TYPES[idx] : key;
  };

  const getItemsForSlot = (date: string, mealTypeKey: string): GrocyMealPlanItem[] =>
    mealPlan.filter(item => normalizeDay(item.day) === date && getMealTypeKey(item.note) === mealTypeKey);

  const getUnclassifiedItems = (date: string): GrocyMealPlanItem[] =>
    mealPlan.filter(item => normalizeDay(item.day) === date && getMealTypeKey(item.note) === null);

  const addMeal = async (recipe: GrocyRecipe) => {
    if (!addSlot) return;
    try {
      await grocyPost('objects/meal_plan', {
        day: addSlot.day,
        recipe_id: recipe.id,
        recipe_servings: addServings,
        note: addSlot.typeKey, // always store English key
        type: 'recipe',
      });
      setAddSlot(null);
      setRecipeSearch('');
      await fetchData();
    } catch {
      // silently fail
    }
  };

  const addNote = async () => {
    if (!addSlot || !noteText.trim()) return;
    try {
      await grocyPost('objects/meal_plan', {
        day: addSlot.day,
        note: `${addSlot.typeKey}: ${noteText}`,
        type: 'note',
      });
      setAddSlot(null);
      setNoteText('');
      await fetchData();
    } catch {
      // silently fail
    }
  };

  const removeMeal = async (id: number) => {
    setMealPlan(prev => prev.filter(i => i.id !== id));
    await grocyDelete(`objects/meal_plan/${id}`);
  };

  const addWeekToShoppingList = async () => {
    const hasItems = mealPlan.some(item => weekDates.includes(normalizeDay(item.day)));
    if (!hasItems) return;
    await grocyPost('meal_plan/add-not-fulfilled-products-to-shopping-list', {
      week_start: weekDates[0],
      week_end: weekDates[6],
    });
  };

  const filteredRecipes = recipes.filter(r =>
    r.name.toLowerCase().includes(recipeSearch.toLowerCase())
  ).slice(0, 12);

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString(t.mealplan_date_locale, { month: 'short', day: 'numeric' });
  };

  const hasAnyItemThisWeek = mealPlan.some(item => weekDates.includes(normalizeDay(item.day)));
  const hasUnclassifiedThisWeek = weekDates.some(date => getUnclassifiedItems(date).length > 0);

  if (error) return <ErrorMessage message={error} onRetry={fetchData} />;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Week navigation */}
      <div className="flex items-center gap-3">
        <button onClick={() => setWeekOffset(o => o - 1)} className="btn-secondary p-2">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 text-center">
          <span className="font-medium text-gray-700 text-sm">
            {weekOffset === 0 ? t.mealplan_this_week : weekOffset === 1 ? t.mealplan_next_week : weekOffset === -1 ? t.mealplan_last_week : t.mealplan_week_of(formatDate(weekDates[0]))}
          </span>
          <span className="text-xs text-gray-400 block">
            {formatDate(weekDates[0])} – {formatDate(weekDates[6])}
          </span>
        </div>
        <button onClick={() => setWeekOffset(o => o + 1)} className="btn-secondary p-2">
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          onClick={addWeekToShoppingList}
          className="btn-secondary"
          title={t.mealplan_add_shopping}
        >
          <ShoppingCart className="w-4 h-4" />
          <span className="hidden sm:inline">{t.mealplan_add_shopping}</span>
        </button>
      </div>

      {/* Calendar grid — desktop */}
      {loading ? (
        <div className="hidden md:grid grid-cols-7 gap-2">
          {DAYS.map(d => (
            <div key={d} className="space-y-2">
              <div className="h-6 bg-surface-100 rounded animate-pulse" />
              {MEAL_TYPES.map(mt => <div key={mt} className="h-20 bg-surface-100 rounded-xl animate-pulse" />)}
            </div>
          ))}
        </div>
      ) : (
        <div className="hidden md:block overflow-x-auto">
          <div className="min-w-[720px]">
            {/* Day headers */}
            <div className="grid grid-cols-7 gap-2 mb-2">
              {DAYS.map((day, i) => (
                <div key={day} className="text-center">
                  <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{day.slice(0, 3)}</div>
                  <div className="text-xs text-gray-400">{formatDate(weekDates[i])}</div>
                </div>
              ))}
            </div>

            {/* Typed meal rows */}
            {ENGLISH_MEAL_TYPES.map((mealTypeKey, idx) => (
              <div key={mealTypeKey} className="mb-3">
                <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 px-1">{MEAL_TYPES[idx]}</div>
                <div className="grid grid-cols-7 gap-2">
                  {weekDates.map((date) => {
                    const items = getItemsForSlot(date, mealTypeKey);
                    return (
                      <div key={date} className="space-y-1">
                        {items.map(item => (
                          <MealCard key={item.id} item={item} onRemove={removeMeal} />
                        ))}
                        <AddCell onClick={() => setAddSlot({ day: date, type: MEAL_TYPES[idx], typeKey: mealTypeKey })} />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Other row */}
            {hasUnclassifiedThisWeek && (
              <div className="mb-3">
                <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 px-1">{t.mealplan_other}</div>
                <div className="grid grid-cols-7 gap-2">
                  {weekDates.map((date) => {
                    const items = getUnclassifiedItems(date);
                    return (
                      <div key={date} className="space-y-1 min-h-[36px]">
                        {items.map(item => (
                          <MealCard key={item.id} item={item} onRemove={removeMeal} showNote />
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile day list */}
      {loading ? (
        <div className="md:hidden space-y-2">
          {DAYS.map(d => (
            <div key={d} className="h-16 bg-surface-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="md:hidden space-y-2">
          {weekDates.map((date, i) => {
            const dayItems = [
              ...ENGLISH_MEAL_TYPES.flatMap((key, idx) => getItemsForSlot(date, key).map(item => ({ item, type: MEAL_TYPES[idx] }))),
              ...getUnclassifiedItems(date).map(item => ({ item, type: t.mealplan_other })),
            ];
            const isToday = date === new Date().toISOString().split('T')[0];
            return (
              <div key={date} className={`card overflow-hidden ${isToday ? 'ring-1 ring-primary-300' : ''}`}>
                {/* Day header */}
                <div className={`flex items-center justify-between px-4 py-2.5 border-b border-surface-100 ${isToday ? 'bg-primary-50' : 'bg-surface-50'}`}>
                  <div>
                    <span className={`text-sm font-semibold ${isToday ? 'text-primary-700' : 'text-gray-700'}`}>{DAYS[i]}</span>
                    <span className="text-xs text-gray-400 ml-2">{formatDate(date)}</span>
                    {isToday && <span className="ml-2 text-xs font-medium text-primary-600 bg-primary-100 px-1.5 py-0.5 rounded-full">{t.mealplan_today}</span>}
                  </div>
                </div>
                {/* Meal slots */}
                <div className="divide-y divide-surface-100">
                  {ENGLISH_MEAL_TYPES.map((mealTypeKey, idx) => {
                    const items = getItemsForSlot(date, mealTypeKey);
                    return (
                      <div key={mealTypeKey} className="flex items-start gap-3 px-4 py-2.5">
                        <span className="text-xs font-medium text-gray-400 uppercase tracking-wider w-16 flex-shrink-0 pt-1">{MEAL_TYPES[idx].slice(0, 5)}</span>
                        <div className="flex-1 min-w-0 space-y-1">
                          {items.map(item => (
                            <div key={item.id} className="flex items-center gap-2 bg-surface-50 rounded-lg px-2.5 py-1.5">
                              <span className="text-sm text-gray-700 flex-1 truncate">
                                {item.type === 'recipe' ? (item.recipe?.name ?? 'Recipe') : (item.note ?? 'Note')}
                              </span>
                              {item.recipe_servings && (
                                <span className="text-xs text-gray-400 flex-shrink-0">{item.recipe_servings} srv</span>
                              )}
                              <button
                                onClick={() => removeMeal(item.id)}
                                className="p-0.5 rounded hover:text-danger-500 text-gray-300 transition-colors flex-shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            onClick={() => setAddSlot({ day: date, type: MEAL_TYPES[idx], typeKey: mealTypeKey })}
                            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-primary-500 transition-colors py-0.5"
                          >
                            <Plus className="w-3 h-3" />
                            {t.mealplan_add_btn}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!hasAnyItemThisWeek && !loading && (
        <EmptyState
          icon={CalendarDays}
          title={t.mealplan_empty_title}
          description={t.mealplan_empty_description}
        />
      )}

      {/* Add meal modal */}
      {addSlot && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => { setAddSlot(null); setRecipeSearch(''); setNoteText(''); }}
        >
          <div className="card p-6 w-full max-w-md animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">
                {t.mealplan_modal_add(addSlot.type, formatDate(addSlot.day))}
              </h3>
              <button
                onClick={() => { setAddSlot(null); setRecipeSearch(''); setNoteText(''); }}
                className="p-1.5 rounded-lg hover:bg-surface-100 text-gray-400 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-4">
              <label className="text-xs font-medium text-gray-400 uppercase tracking-wider block mb-2">{t.mealplan_recipe_label}</label>
              <input
                type="text"
                value={recipeSearch}
                onChange={e => setRecipeSearch(e.target.value)}
                placeholder={t.mealplan_recipe_search}
                className="input mb-2"
                autoFocus
              />
              <div className="max-h-40 overflow-y-auto rounded-lg border border-surface-200">
                {filteredRecipes.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-4">{t.mealplan_no_recipes}</p>
                ) : (
                  filteredRecipes.map(r => (
                    <button
                      key={r.id}
                      onClick={() => addMeal(r)}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-primary-50 hover:text-primary-700 transition-colors border-b border-surface-100 last:border-0 flex items-center gap-2"
                    >
                      <UtensilsCrossed className="w-3 h-3 text-gray-300 flex-shrink-0" />
                      {r.name}
                    </button>
                  ))
                )}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs text-gray-400">{t.mealplan_servings_label}</span>
                <input
                  type="number"
                  value={addServings}
                  onChange={e => setAddServings(parseInt(e.target.value) || 1)}
                  min="1"
                  className="input w-16 text-center"
                />
              </div>
            </div>

            <div className="border-t border-surface-100 pt-4">
              <label className="text-xs font-medium text-gray-400 uppercase tracking-wider block mb-2">{t.mealplan_note_label}</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteText}
                  onChange={e => setNoteText(e.target.value)}
                  placeholder={t.mealplan_note_placeholder}
                  className="input flex-1"
                  onKeyDown={e => e.key === 'Enter' && addNote()}
                />
                <button onClick={addNote} disabled={!noteText.trim()} className="btn-secondary">{t.mealplan_add_btn}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MealCard({ item, onRemove, showNote }: {
  item: GrocyMealPlanItem;
  onRemove: (id: number) => void;
  showNote?: boolean;
}) {
  const label = item.type === 'recipe'
    ? (item.recipe?.name ?? 'Recipe')
    : (item.note ?? 'Note');

  return (
    <div className="bg-white border border-surface-200 rounded-xl shadow-sm p-2 flex flex-col gap-0.5 group">
      <div className="flex items-start justify-between gap-1">
        <span className="text-xs font-medium text-gray-700 leading-tight line-clamp-2 flex-1">
          {label}
        </span>
        <button
          onClick={() => onRemove(item.id)}
          className="flex-shrink-0 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-danger-50 hover:text-danger-500 text-gray-300 transition-all"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      {item.recipe_servings && (
        <span className="text-xs text-gray-400">{item.recipe_servings} srv</span>
      )}
      {showNote && item.note && (
        <span className="text-xs text-gray-400 truncate">{item.note}</span>
      )}
    </div>
  );
}

function AddCell({ onClick }: { onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className="min-h-[36px] rounded-xl border border-dashed border-surface-200 hover:border-primary-300 hover:bg-primary-50/30 cursor-pointer flex items-center justify-center transition-all duration-150"
    >
      <Plus className="w-3.5 h-3.5 text-surface-300" />
    </div>
  );
}
