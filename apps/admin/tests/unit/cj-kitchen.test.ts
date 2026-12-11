import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isKitchenCategory, suggestKitchenCategories, type CjCategory } from '../../src/server/cj-kitchen';

const c = (name: string, second: string, first = 'Home, Garden & Furniture'): CjCategory => ({ id: name, name, second, first });

test('suggested kitchen-utensil categories: utensils in the kitchen area, not appliances, storage, drinkware or clothing', () => {
  const tree = [
    c('Cookware', 'Kitchen, Dining & Bar'),
    c('Kitchen Tools & Gadgets', 'Kitchen, Dining & Bar'),
    c('Bakeware', 'Kitchen, Dining & Bar'),
    c('Kitchen Knives & Accessories', 'Kitchen, Dining & Bar'),
    c('Drinkware', 'Kitchen, Dining & Bar'),
    c('Bar & Wine Tools', 'Kitchen, Dining & Bar'),
    c('Kitchen Storage', 'Home Storage'),
    c('Electric Kettles', 'Kitchen Appliances', 'Home Appliances'),
    c('Hoodies & Sweatshirts', 'Tops & Sets', "Women's Clothing"),
    c('Hand Tools', 'Tools', 'Tools & Home Improvement'),
  ];
  assert.deepEqual(suggestKitchenCategories(tree).map((x) => x.name), ['Cookware', 'Kitchen Tools & Gadgets', 'Bakeware', 'Kitchen Knives & Accessories']);
});

test('only kitchen-area categories may be saved', () => {
  assert.equal(isKitchenCategory(c('Cookware', 'Kitchen, Dining & Bar')), true);
  assert.equal(isKitchenCategory(c('Kitchen Storage', 'Home Storage')), true);
  assert.equal(isKitchenCategory(c('Hoodies & Sweatshirts', 'Tops & Sets')), false);
  assert.equal(isKitchenCategory(c('Hand Tools', 'Tools')), false);
});
