require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');

const app = express();

connectDB();

app.use(cors());
app.use(express.json());

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/items', require('./routes/itemRoutes'));
app.use('/api/sales', require('./routes/salesRoutes'));
app.use('/api/stock', require('./routes/stockRoutes'));
app.use('/api/logs', require('./routes/logRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/whatsapp', require('./routes/whatsappRoutes'));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
