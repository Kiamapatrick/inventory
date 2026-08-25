const cron = require('node-cron');
const PaymentReminder = require('../models/PaymentReminder');
const CreditTransaction = require('../models/CreditTransaction');
const Customer = require('../models/Customer');
const whatsapp = require('./whatsapp');
const tims = require('./tims');

const REMINDER_TYPES = [
  { key: 'due_soon', daysBefore: 3, template: 'payment_due_soon' },
  { key: 'due_today', daysBefore: 0, template: 'payment_due_today' },
  { key: 'overdue_3', daysAfter: 3, template: 'payment_overdue' },
  { key: 'overdue_7', daysAfter: 7, template: 'payment_urgent' },
  { key: 'overdue_14', daysAfter: 14, template: 'payment_final' }
];

class ReminderService {
  constructor() {
    this.job = null;
    this.timezone = process.env.REMINDER_TIMEZONE || 'Africa/Nairobi';
  }

  start() {
    if (this.job) return;
    
    if (process.env.REMINDER_SCHEDULE_ENABLED !== 'true') {
      console.log('Reminder scheduler disabled');
      return;
    }

    this.job = cron.schedule('0 9 * * *', async () => {
      console.log('Running daily reminder check...');
      await this.processReminders();
    }, {
      scheduled: true,
      timezone: this.timezone
    });

    console.log(`Reminder scheduler started (timezone: ${this.timezone})`);
  }

  stop() {
    if (this.job) {
      this.job.stop();
      this.job = null;
      console.log('Reminder scheduler stopped');
    }
  }

  async processReminders() {
    try {
      const now = new Date();
      const today = new Date(now);
      today.setHours(0, 0, 0, 0);

      for (const reminderType of REMINDER_TYPES) {
        await this.scheduleRemindersForType(reminderType, today);
      }

      await this.sendPendingReminders();
    } catch (err) {
      console.error('Reminder processing error:', err);
    }
  }

  async scheduleRemindersForType(type, today) {
    let targetDate;
    if (type.daysBefore !== undefined) {
      targetDate = new Date(today);
      targetDate.setDate(today.getDate() + type.daysBefore);
    } else if (type.daysAfter !== undefined) {
      targetDate = new Date(today);
      targetDate.setDate(today.getDate() - type.daysAfter);
    } else {
      return;
    }

    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const overdueTransactions = await CreditTransaction.find({
      type: 'sale',
      balanceAfter: { $gt: 0 },
      dueDate: { $gte: startOfDay, $lte: endOfDay }
    }).populate('customerId');

    for (const transaction of overdueTransactions) {
      const customer = transaction.customerId;
      if (!customer || customer.status !== 'active') continue;

      const existing = await PaymentReminder.findOne({
        customerId: customer._id,
        creditTransactionId: transaction._id,
        type: type.key,
        status: { $in: ['pending', 'sent', 'delivered', 'read'] }
      });

      if (!existing) {
        await PaymentReminder.create({
          customerId: customer._id,
          creditTransactionId: transaction._id,
          type: type.key,
          scheduledFor: new Date(targetDate),
          maxRetries: 3
        });
      }
    }
  }

  async sendPendingReminders() {
    const pendingReminders = await PaymentReminder.find({
      status: 'pending',
      scheduledFor: { $lte: new Date() },
      retryCount: { $lt: 3 }
    }).populate('customerId').populate('creditTransactionId');

    for (const reminder of pendingReminders) {
      await this.sendReminder(reminder);
    }
  }

  async sendReminder(reminder) {
    const customer = reminder.customerId;
    const transaction = reminder.creditTransactionId;

    if (!customer || !transaction) {
      reminder.status = 'failed';
      reminder.error = 'Customer or transaction not found';
      await reminder.save();
      return;
    }

    const daysOverdue = this.calculateDaysOverdue(transaction.dueDate);
    const templateData = this.buildTemplateData(customer, transaction, daysOverdue);

    try {
      const result = await whatsapp.sendTemplateMessage(
        customer.phone,
        reminderTypeTemplates[reminder.type],
        'en',
        templateData
      );

      if (result.success) {
        reminder.status = 'sent';
        reminder.sentAt = new Date();
        reminder.whatsappMessageId = result.data?.messages?.[0]?.id;
      } else {
        reminder.status = 'failed';
        reminder.error = result.error;
        reminder.retryCount++;
      }
    } catch (err) {
      reminder.status = 'failed';
      reminder.error = err.message;
      reminder.retryCount++;
    }

    await reminder.save();
  }

  calculateDaysOverdue(dueDate) {
    if (!dueDate) return 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);
    const diff = Math.ceil((now - due) / (1000 * 60 * 60 * 24));
    return Math.max(0, diff);
  }

  buildTemplateData(customer, transaction, daysOverdue) {
    const components = [
      {
        type: 'body',
        parameters: [
          { type: 'text', text: customer.name },
          { type: 'text', text: transaction.reference || transaction._id.toString().slice(-8).toUpperCase() },
          { type: 'text', text: `KES ${transaction.amount.toLocaleString()}` },
          { type: 'text', text: transaction.dueDate ? new Date(transaction.dueDate).toLocaleDateString('en-KE') : 'N/A' },
          { type: 'text', text: daysOverdue > 0 ? `${daysOverdue} days` : 'Not yet due' }
        ]
      }
    ];

    return components;
  }

  async triggerManualReminder(customerId, transactionId, type) {
    const reminder = await PaymentReminder.findOne({
      customerId,
      creditTransactionId: transactionId,
      type
    });

    if (reminder) {
      reminder.scheduledFor = new Date();
      reminder.status = 'pending';
      reminder.retryCount = 0;
      await reminder.save();
      await this.sendReminder(reminder);
    }
  }

  async getReminderStats(customerId = null) {
    const filter = customerId ? { customerId } : {};
    const stats = await PaymentReminder.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    return stats.reduce((acc, s) => ({ ...acc, [s._id]: s.count }), {});
  }
}

const reminderTypeTemplates = {
  due_soon: 'payment_due_soon',
  due_today: 'payment_due_today',
  overdue_3: 'payment_overdue',
  overdue_7: 'payment_urgent',
  overdue_14: 'payment_final',
  final_notice: 'payment_final'
};

module.exports = new ReminderService();