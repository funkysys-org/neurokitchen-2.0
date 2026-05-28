export interface GrocyProduct {
  id: number;
  name: string;
  description?: string;
  location_id?: number;
  qu_id_stock?: number;
  qu_id_purchase?: number;
  min_stock_amount?: number;
  picture_file_name?: string;
}

export interface GrocyStockEntry {
  product_id: number;
  amount: number;
  best_before_date?: string;
  open?: number;
  product: GrocyProduct;
  quantity_unit_stock?: { name: string; name_plural: string };
}

export interface GrocyShoppingList {
  id: number;
  name: string;
  description?: string;
}

export interface GrocyShoppingListItem {
  id: number;
  shopping_list_id: number;
  product_id?: number;
  note?: string;
  amount: number;
  qu_id?: number;
  done: number;
  product?: GrocyProduct;
  quantity_unit?: { name: string; name_plural: string };
}

export interface GrocyRecipe {
  id: number;
  name: string;
  description?: string;
  base_servings?: number;
  desired_servings?: number;
  picture_file_name?: string;
  not_check_shoppinglist?: number;
}

export interface GrocyRecipePosition {
  id: number;
  recipe_id: number;
  product_id: number;
  amount: number;
  qu_id?: number;
  note?: string;
  product?: GrocyProduct;
  quantity_unit?: { name: string; name_plural: string };
  stock_amount?: number;
}

export interface GrocyMealPlanItem {
  id: number;
  day: string;
  recipe_id?: number;
  recipe_servings?: number;
  note?: string;
  product_id?: number;
  product_amount?: number;
  product_qu_id?: number;
  section_id?: number;
  type: 'recipe' | 'note' | 'product';
  recipe?: GrocyRecipe;
  product?: GrocyProduct;
}

export interface GrocySystemInfo {
  grocy_version: { Version: string };
  php_version: string;
}
