// Country Sales (`g-cube-country-sales`), the sample on a cube, as a person builds it in the Canvas (`recipe.ts`).
//
// A country manager picks a country at the top and every tile follows: four that show an answer, and the cube itself beside them.
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

/** Net Sales leaves these orders out by itself. A tile that counts something else has to be told, or it does not agree with the money beside it. */
const WITHOUT_LOST_ORDERS = [{ member: 'Status', operator: 'notIn' as const, values: ['Cancelled', 'Returned'] }];

export const recipe: Recipe = {
  id: 'cube-country-sales',
  title: 'Country Sales',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    { kind: 'filters', filters: [{ label: 'Country', column: 'cube_demo.shop_customers.country' }] },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-title',
      text: `# Country Sales

What the country you picked sold: the money and the units, the channels its orders came through, the categories that earned it - and the shop cube itself, for the questions this page does not answer.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Net Sales
    { kind: 'pickCube', key: 'w-kpi-net', cubeId: 'online-sales' },
    { kind: 'cubeFields', cube: { dimensions: [], measures: ['NetSales'] } },
    { kind: 'place', grid: { x: 0, y: 1, w: 6, h: 2 } },

    // Units
    { kind: 'pickCube', key: 'w-kpi-units', cubeId: 'online-sales' },
    { kind: 'cubeFields', cube: { dimensions: [], measures: ['Units'], filters: WITHOUT_LOST_ORDERS } },
    { kind: 'place', grid: { x: 6, y: 1, w: 6, h: 2 } },

    // Orders by Channel
    { kind: 'pickCube', key: 'w-orders-channel', cubeId: 'online-sales' },
    { kind: 'cubeFields', cube: { dimensions: ['Channel'], measures: ['Orders'], filters: WITHOUT_LOST_ORDERS } },
    { kind: 'place', grid: { x: 0, y: 3, w: 6, h: 4 } },

    // Net Sales by Category
    { kind: 'pickCube', key: 'w-net-category', cubeId: 'online-sales' },
    { kind: 'cubeFields', cube: { dimensions: ['Category'], measures: ['NetSales'], order: { member: 'NetSales', dir: 'desc' } } },
    { kind: 'visualizeAs', widget: 'tabulator' },
    { kind: 'place', grid: { x: 6, y: 3, w: 6, h: 4 } },

    // The cube itself, for the reader's own questions
    { kind: 'pickCube', key: 'w-live-shop', cubeId: 'online-sales' },
    { kind: 'cubeFields', cube: { dimensions: ['Channel'], measures: ['NetSales'], filters: WITHOUT_LOST_ORDERS } },
    { kind: 'visualizeAs', widget: 'tabulator' },
    { kind: 'viewersPick' },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Ask your own questions' } },
    { kind: 'place', grid: { x: 0, y: 7, w: 12, h: 8 } },

    { kind: 'publish' },
  ],
};

export default recipe;
