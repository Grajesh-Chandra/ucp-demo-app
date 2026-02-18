const express = require('express');
const router = express.Router();
const { productsDb } = require('../db');

router.get('/products', (req, res) => {
  const products = productsDb.prepare('SELECT * FROM products WHERE in_stock = 1').all();

  const formatted = products.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    price: {
      amount: p.price_cents,
      currency: p.currency,
      display: `$${(p.price_cents / 100).toFixed(2)}`,
    },
    image_url: p.image_url,
    category: p.category,
  }));

  res.json({ products: formatted });
});

module.exports = router;
