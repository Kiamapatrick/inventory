require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// ── Models ────────────────────────────────────────────────────────────────────
const User = require('./models/User');
const Item = require('./models/Item');
const Log  = require('./models/Log');

// ── Seed Data ─────────────────────────────────────────────────────────────────
const USERS = [
  { username: 'admin',   password: 'admin123',  role: 'owner' },
  { username: 'alice',   password: 'staff123',  role: 'staff' },
  { username: 'brian',   password: 'staff123',  role: 'staff' },
];

const PRODUCTS = [
  { name: 'Nike Air Max 90',      sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'], price: 12500 },
  { name: 'Jordan 1 Retro High',  sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],          price: 18000 },
  { name: 'Adidas Ultraboost 22', sizes: ['UK 8', 'UK 9', 'UK 10', 'UK 11'],         price: 14000 },
  { name: 'New Balance 550',      sizes: ['UK 7', 'UK 8', 'UK 9'],                   price: 9500  },
  { name: 'Vans Old Skool',       sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],          price: 7000  },
  { name: 'Polo Shirt',           sizes: ['S', 'M', 'L', 'XL'],                      price: 2800  },
  { name: 'Denim Jacket',         sizes: ['S', 'M', 'L', 'XL', 'XXL'],              price: 5500  },
  { name: 'Cargo Pants',          sizes: ['30x32', '32x32', '34x32', '36x32'],       price: 3800  },
  { name: 'Graphic Tee',          sizes: ['S', 'M', 'L', 'XL'],                      price: 1500  },
  { name: 'Hoodie Classic',       sizes: ['M', 'L', 'XL', 'XXL'],                    price: 4200  },
];

// How many of each size to add per product
const QTY_PER_SIZE = 5;

// ── Helpers ───────────────────────────────────────────────────────────────────
function sku(name, size, ts, i) {
  return `${name.toUpperCase().replace(/\s+/g, '-')}-${size.toUpperCase().replace(/\s+/g, '')}-${ts}-${i}`;
}

function randomDaysAgo(max) {
  const ms = Math.floor(Math.random() * max * 24 * 60 * 60 * 1000);
  return new Date(Date.now() - ms);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('✔  Connected to MongoDB');

  // Wipe existing data
  await Promise.all([User.deleteMany(), Item.deleteMany(), Log.deleteMany()]);
  console.log('✔  Cleared existing data');

  // ── Users ──────────────────────────────────────────────────────────────────
  const createdUsers = [];
  for (const u of USERS) {
    const hashed = await bcrypt.hash(u.password, 10);
    const user = await User.create({ username: u.username, password: hashed, role: u.role });
    createdUsers.push(user);
    console.log(`   👤  ${u.role.padEnd(5)}  ${u.username}  /  ${u.password}`);
  }
  const ownerUser = createdUsers.find(u => u.role === 'owner');
  const staffUsers = createdUsers.filter(u => u.role === 'staff');

  // ── Items ──────────────────────────────────────────────────────────────────
  const allItems = [];
  const ts = Date.now();

  for (const product of PRODUCTS) {
    for (const size of product.sizes) {
      for (let i = 0; i < QTY_PER_SIZE; i++) {
        allItems.push({
          name: product.name,
          size,
          price: product.price,
          sku: sku(product.name, size, ts, `${size.replace(/\s/g,'')}${i}`),
          status: 'in_stock',
          createdAt: randomDaysAgo(30),
        });
      }
    }
  }

  const insertedItems = await Item.insertMany(allItems);
  console.log(`✔  Inserted ${insertedItems.length} items`);

  // Log STOCK_ADD for each unique product+size combo (one log per batch)
  const loggedCombos = new Set();
  for (const item of insertedItems) {
    const key = `${item.name}||${item.size}`;
    if (!loggedCombos.has(key)) {
      loggedCombos.add(key);
      await Log.create({
        action: 'STOCK_ADD',
        itemId: item._id,
        userId: ownerUser._id,
        details: `Added ${QTY_PER_SIZE}× ${item.name} size ${item.size}`,
        timestamp: item.createdAt,
      });
    }
  }

  // ── Mark some items as SOLD ────────────────────────────────────────────────
  // Sell 2 of each size across all products (roughly 40 % sold)
  const toSell = [];
  for (const product of PRODUCTS) {
    for (const size of product.sizes) {
      const matching = insertedItems.filter(
        it => it.name === product.name && it.size === size
      );
      toSell.push(...matching.slice(0, 2));
    }
  }

  for (const item of toSell) {
    const soldAt = randomDaysAgo(20);
    const seller = pick(staffUsers);
    await Item.findByIdAndUpdate(item._id, { status: 'sold', soldAt });
    await Log.create({
      action: 'SALE',
      itemId: item._id,
      userId: seller._id,
      details: `Sold ${item.name} size ${item.size} @ KES ${item.price.toLocaleString()}`,
      timestamp: soldAt,
    });
  }
  console.log(`✔  Marked ${toSell.length} items as sold`);

  // ── Mark some items as MISSING ─────────────────────────────────────────────
  // Pick 1 random in-stock item from 3 different products and flag missing
  const inStockNow = await Item.find({ status: 'in_stock' });
  const missingPicks = [];
  const usedProducts = new Set();
  for (const item of inStockNow) {
    if (!usedProducts.has(item.name) && missingPicks.length < 3) {
      usedProducts.add(item.name);
      missingPicks.push(item);
    }
  }

  for (const item of missingPicks) {
    const checkedAt = randomDaysAgo(5);
    const checker = pick(staffUsers);
    await Item.findByIdAndUpdate(item._id, { status: 'missing' });
    await Log.create({
      action: 'MARK_MISSING',
      itemId: item._id,
      userId: checker._id,
      details: `Stock check: ${item.name} ${item.size} — 1 unit unaccounted for`,
      timestamp: checkedAt,
    });
  }
  console.log(`✔  Marked ${missingPicks.length} items as missing`);

  // ── A few stock-check logs ─────────────────────────────────────────────────
  for (let i = 0; i < 5; i++) {
    const product = pick(PRODUCTS);
    const size = pick(product.sizes);
    const checker = pick([ownerUser, ...staffUsers]);
    const expected = QTY_PER_SIZE;
    const counted = expected - Math.floor(Math.random() * 2);
    await Log.create({
      action: 'STOCK_CHECK',
      userId: checker._id,
      details: `Checked ${product.name} ${size}: expected ${expected}, counted ${counted}, missing ${expected - counted}`,
      timestamp: randomDaysAgo(7),
    });
  }
  console.log(`✔  Created stock-check log entries`);

  // ── Summary ────────────────────────────────────────────────────────────────
  const [inStock, sold, missing] = await Promise.all([
    Item.countDocuments({ status: 'in_stock' }),
    Item.countDocuments({ status: 'sold' }),
    Item.countDocuments({ status: 'missing' }),
  ]);

  console.log('\n─────────────────────────────────────');
  console.log('  Seed complete!');
  console.log(`  In stock : ${inStock}`);
  console.log(`  Sold     : ${sold}`);
  console.log(`  Missing  : ${missing}`);
  console.log('─────────────────────────────────────');
  console.log('\n  Login credentials:');
  for (const u of USERS) {
    console.log(`  ${u.role.padEnd(5)}  ${u.username.padEnd(10)}  ${u.password}`);
  }
  console.log('');

  await mongoose.disconnect();
}

seed().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});
