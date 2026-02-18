const { productsDb } = require('./db');

const products = [
  {
    id: 'bouquet_roses',
    title: 'Red Rose Bouquet',
    description: 'A stunning arrangement of 12 premium long-stemmed red roses, hand-tied with eucalyptus.',
    price_cents: 4999,
    currency: 'USD',
    image_url: '/images/roses.jpg',
    category: 'bouquets',
    in_stock: 1,
  },
  {
    id: 'bouquet_sunflowers',
    title: 'Sunflower Delight',
    description: 'Bright and cheerful sunflower arrangement with seasonal greenery.',
    price_cents: 3499,
    currency: 'USD',
    image_url: '/images/sunflowers.jpg',
    category: 'bouquets',
    in_stock: 1,
  },
  {
    id: 'bouquet_lilies',
    title: 'Oriental Lily Elegance',
    description: 'Fragrant oriental lilies in white and pink, arranged with ferns.',
    price_cents: 5499,
    currency: 'USD',
    image_url: '/images/lilies.jpg',
    category: 'bouquets',
    in_stock: 1,
  },
  {
    id: 'bouquet_mixed',
    title: 'Garden Mix Bouquet',
    description: 'A vibrant seasonal mix of roses, daisies, carnations, and chrysanthemums.',
    price_cents: 3999,
    currency: 'USD',
    image_url: '/images/mixed.jpg',
    category: 'bouquets',
    in_stock: 1,
  },
  {
    id: 'pot_ceramic',
    title: 'Ceramic Plant Pot',
    description: 'Hand-crafted glazed ceramic pot, perfect for indoor plants. 6-inch diameter.',
    price_cents: 2499,
    currency: 'USD',
    image_url: '/images/ceramic_pot.jpg',
    category: 'accessories',
    in_stock: 1,
  },
  {
    id: 'plant_succulent',
    title: 'Succulent Garden',
    description: 'Assorted succulents in a decorative wooden planter.',
    price_cents: 2999,
    currency: 'USD',
    image_url: '/images/succulent.jpg',
    category: 'plants',
    in_stock: 1,
  },
];

const insert = productsDb.prepare(`
  INSERT OR REPLACE INTO products (id, title, description, price_cents, currency, image_url, category, in_stock)
  VALUES (@id, @title, @description, @price_cents, @currency, @image_url, @category, @in_stock)
`);

const seedAll = productsDb.transaction((items) => {
  for (const item of items) {
    insert.run(item);
  }
});

seedAll(products);
console.log(`✓ Seeded ${products.length} products into the database.`);
