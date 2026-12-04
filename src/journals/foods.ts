import { foodPortion, type Food } from './model';
import { extraFoods } from './foodExtra';

type Portion = readonly [id: string, name: string, grams: number, kcal: number, protein: number, fat: number, carbs: number, fiber: number];

const usda: Portion[] = [
  ['09003', 'Яблоко с кожурой, сырое', 100, 52, 0.26, 0.17, 13.81, 2.4],
  ['09040', 'Банан, сырой', 100, 89, 1.09, 0.33, 22.84, 2.6],
  ['01129', 'Яйцо куриное, вкрутую', 100, 155, 12.58, 10.61, 1.12, 0],
  ['05064', 'Куриная грудка, запечённая без кожи', 100, 165, 31.02, 3.57, 0, 0],
  ['20345', 'Рис белый длиннозёрный, отварной', 100, 130, 2.69, 0.28, 28.17, 0.4],
  ['20010', 'Гречневая крупа, отварная', 100, 92, 3.38, 0.62, 19.94, 2.7],
  ['08121', 'Овсяная каша, на воде без соли', 100, 71, 2.54, 1.52, 12, 1.7],
  ['01116', 'Йогурт натуральный из цельного молока', 100, 61, 3.47, 3.25, 4.66, 0],
];

const fruit: Portion[] = [
  ['avocado', 'Авокадо, сырое', 30, 50, 1, 4.5, 3, 1],
  ['cantaloupe', 'Дыня канталупа, сырая', 134, 50, 1, 0, 12, 1],
  ['grapefruit', 'Грейпфрут, сырой', 154, 60, 1, 0, 15, 2],
  ['grapes', 'Виноград, сырой', 126, 90, 0, 0, 23, 1],
  ['honeydew', 'Медовая дыня, сырая', 134, 50, 1, 0, 12, 1],
  ['kiwi', 'Киви, сырое', 148, 90, 1, 1, 20, 4],
  ['lemon', 'Лимон, сырой', 58, 15, 0, 0, 5, 2],
  ['lime', 'Лайм, сырой', 67, 20, 0, 0, 7, 2],
  ['nectarine', 'Нектарин, сырой', 140, 60, 1, 0.5, 15, 2],
  ['orange', 'Апельсин, сырой', 154, 80, 1, 0, 19, 3],
  ['peach', 'Персик, сырой', 147, 60, 1, 0.5, 15, 2],
  ['pear', 'Груша, сырая', 166, 100, 1, 0, 26, 6],
  ['pineapple', 'Ананас, сырой', 112, 50, 1, 0, 13, 1],
  ['plums', 'Слива, сырая', 151, 70, 1, 0, 19, 2],
  ['strawberries', 'Клубника, сырая', 147, 50, 1, 0, 11, 2],
  ['cherry', 'Черешня, сырая', 140, 100, 1, 0, 26, 1],
  ['tangerine', 'Мандарин, сырой', 109, 50, 1, 0, 13, 2],
  ['watermelon', 'Арбуз, сырой', 280, 80, 1, 0, 21, 1],
];

const vegetables: Portion[] = [
  ['asparagus', 'Спаржа, сырая', 93, 20, 2, 0, 4, 2],
  ['bell-pepper', 'Сладкий перец, сырой', 148, 25, 1, 0, 6, 2],
  ['broccoli', 'Брокколи, сырая', 148, 45, 4, 0.5, 8, 3],
  ['carrot', 'Морковь, сырая', 78, 30, 1, 0, 7, 2],
  ['cauliflower', 'Цветная капуста, сырая', 99, 25, 2, 0, 5, 2],
  ['celery', 'Сельдерей черешковый, сырой', 110, 15, 0, 0, 4, 2],
  ['cucumber', 'Огурец, сырой', 99, 10, 1, 0, 2, 1],
  ['green-beans', 'Стручковая фасоль, сырая', 83, 20, 1, 0, 5, 3],
  ['green-cabbage', 'Капуста белокочанная, сырая', 84, 25, 1, 0, 5, 2],
  ['spring-onions', 'Зелёный лук, сырой', 25, 10, 0, 0, 2, 1],
  ['iceberg', 'Салат айсберг, сырой', 89, 10, 1, 0, 2, 1],
  ['leaf-lettuce', 'Салат листовой, сырой', 85, 15, 1, 0, 2, 1],
  ['mushrooms', 'Шампиньоны, сырые', 84, 20, 3, 0, 3, 1],
  ['onion', 'Лук репчатый, сырой', 148, 45, 1, 0, 11, 3],
  ['potato', 'Картофель, сырой вес', 148, 110, 3, 0, 26, 2],
  ['radish', 'Редис, сырой', 85, 10, 0, 0, 3, 1],
  ['summer-squash', 'Кабачок, сырой', 98, 20, 1, 0, 4, 2],
  ['sweet-corn', 'Кукуруза сладкая, сырая', 90, 90, 4, 2.5, 18, 2],
  ['sweet-potato', 'Батат, сырой вес', 130, 100, 2, 0, 23, 4],
  ['tomato', 'Помидор, сырой', 148, 25, 1, 0, 5, 1],
];

const seafood: Portion[] = [
  ['crab', 'Голубой краб, приготовленный', 84, 100, 20, 1, 0, 0],
  ['cod', 'Треска, приготовленная без добавок', 84, 90, 20, 1, 0, 0],
  ['halibut', 'Палтус, приготовленный без добавок', 84, 120, 23, 2, 0, 0],
  ['lobster', 'Омар, приготовленный без добавок', 84, 80, 17, 0.5, 1, 0],
  ['pollock', 'Минтай, приготовленный без добавок', 84, 90, 20, 1, 0, 0],
  ['rainbow-trout', 'Форель радужная, приготовленная без добавок', 84, 140, 20, 6, 0, 0],
  ['salmon', 'Лосось (атлантический, кижуч, нерка, чавыча), приготовленный', 84, 200, 24, 10, 0, 0],
  ['pink-salmon', 'Горбуша / кета, приготовленная без добавок', 84, 130, 22, 4, 0, 0],
  ['shrimp', 'Креветки, приготовленные без добавок', 84, 100, 21, 1.5, 0, 0],
  ['tilapia', 'Тилапия, приготовленная без добавок', 84, 110, 22, 2.5, 0, 0],
  ['tuna', 'Тунец, приготовленный без добавок', 84, 130, 26, 1.5, 0, 0],
];

export const foodSources = [
  {name:'USDA FoodData Central · SR Legacy',url:'https://fdc.nal.usda.gov/'},
  {name:'Таблица сверки FDC ID и справочных значений',url:'https://smallplatepantry.com/method/'},
  { name: 'USDA National Nutrient Database, SR28', url: 'https://catalog.data.gov/dataset/composition-of-foods-raw-processed-prepared-usda-national-nutrient-database-for-standar-28' },
  { name: 'FDA · Фрукты', url: 'https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/raw-fruits-poster-text-version-accessible-version' },
  { name: 'FDA · Овощи', url: 'https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/nutrition-information-raw-vegetables' },
  { name: 'FDA · Рыба и морепродукты', url: 'https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/nutrition-information-cooked-seafood-purchased-raw' },
];

export const foods: Food[] = [
  ...extraFoods,
  ...usda.map(row => makeFood(row, 'usda', 'USDA SR28')),
  ...fruit.map(row => makeFood(row, 'fda', 'FDA · Фрукты')),
  ...vegetables.map(row => makeFood(row, 'fda', 'FDA · Овощи')),
  ...seafood.map(row => makeFood(row, 'fda', 'FDA · Рыба и морепродукты')),
].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

function makeFood([id, name, grams, kcal, protein, fat, carbs, fiber]: Portion, prefix: string, source: string): Food {
  return { id: prefix + ':' + id, name, source, ...foodPortion({ kcal, protein, fat, carbs, fiber }, 10000 / grams) };
}
