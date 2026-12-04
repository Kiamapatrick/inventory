require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const reminders = require('./services/reminders');
const smartAlerts = require('./services/smartAlerts');
const { paystackWebhook } = require('./controllers/paymentController');

const app = express();

connectDB();

app.use(cors());

app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), paystackWebhook);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/items', require('./routes/itemRoutes'));
app.use('/api/sales', require('./routes/salesRoutes'));
app.use('/api/stock', require('./routes/stockRoutes'));
app.use('/api/logs', require('./routes/logRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/whatsapp', require('./routes/whatsappRoutes'));
app.use('/api/customers', require('./routes/customerRoutes'));
app.use('/api/credit', require('./routes/creditRoutes'));
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/tims', require('./routes/timsRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/locations', require('./routes/locationRoutes'));
app.use('/api/transfers', require('./routes/stockTransferRoutes'));
app.use('/api/suppliers', require('./routes/supplierRoutes'));
app.use('/api/purchase-orders', require('./routes/purchaseOrderRoutes'));
app.use('/api/africastalking', require('./routes/africastalkingRoutes'));
app.use('/api/intelligence', require('./routes/intelligenceRoutes'));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  reminders.start();
  smartAlerts.start();
});
