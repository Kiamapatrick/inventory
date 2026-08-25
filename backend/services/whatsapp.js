const axios = require('axios');

const WHATSAPP_BASE = 'https://graph.facebook.com/v18.0';

class WhatsAppService {
  constructor() {
    this.token = process.env.WHATSAPP_TOKEN;
    this.phoneId = process.env.WHATSAPP_PHONE_ID;
  }

  async sendTemplateMessage(to, templateName, languageCode = 'en', components = []) {
    if (!this.token || !this.phoneId) {
      console.warn('WhatsApp not configured');
      return { success: false, error: 'Not configured' };
    }

    try {
      const response = await axios.post(
        `${WHATSAPP_BASE}/${this.phoneId}/messages`,
        {
          messaging_product: 'whatsapp',
          to: this.formatPhoneNumber(to),
          type: 'template',
          template: {
            name: templateName,
            language: { code: languageCode },
            components
          }
        },
        {
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return { success: true, data: response.data };
    } catch (err) {
      console.error('WhatsApp send error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async sendTextMessage(to, text) {
    if (!this.token || !this.phoneId) {
      console.warn('WhatsApp not configured');
      return { success: false, error: 'Not configured' };
    }

    try {
      const response = await axios.post(
        `${WHATSAPP_BASE}/${this.phoneId}/messages`,
        {
          messaging_product: 'whatsapp',
          to: this.formatPhoneNumber(to),
          type: 'text',
          text: { body: text }
        },
        {
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return { success: true, data: response.data };
    } catch (err) {
      console.error('WhatsApp send error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async sendReceipt(to, receiptData, languageCode = 'en') {
    const { customerName, items, total, reference, date } = receiptData;

    const body = `*Receipt - ${reference}*\n\n`;
    const body2 = `Customer: ${customerName}\nDate: ${date}\n\n`;
    const itemsText = items.map((item, i) =>
      `${i + 1}. ${item.name} (${item.size}) - KES ${item.price}`
    ).join('\n');
    const totalText = `\n*Total: KES ${total}*\n\nThank you for shopping with us!`;

    return this.sendTextMessage(to, body + body2 + itemsText + totalText);
  }

  async sendStockAlert(to, alertData, languageCode = 'en') {
    const { itemName, size, currentStock, threshold } = alertData;
    const text = `⚠️ Low Stock Alert\n\n${itemName} (${size})\nCurrent: ${currentStock}\nThreshold: ${threshold}\n\nPlease restock soon.`;
    return this.sendTextMessage(to, text);
  }

  async sendPaymentConfirmation(to, paymentData, languageCode = 'en') {
    const { customerName, amount, reference, channel, date } = paymentData;
    const text = `✅ Payment Received\n\nCustomer: ${customerName}\nAmount: KES ${amount}\nReference: ${reference}\nChannel: ${channel}\nDate: ${date}\n\nThank you!`;
    return this.sendTextMessage(to, text);
  }

  formatPhoneNumber(phone) {
    let cleaned = phone.replace(/\D/g, '');
    if (cleaned.startsWith('0')) {
      cleaned = '254' + cleaned.substring(1);
    } else if (cleaned.startsWith('7') || cleaned.startsWith('1')) {
      cleaned = '254' + cleaned;
    } else if (!cleaned.startsWith('254')) {
      cleaned = '254' + cleaned;
    }
    return cleaned;
  }

  verifyWebhook(mode, token, challenge) {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    if (mode === 'subscribe' && token === verifyToken) {
      return challenge;
    }
    return null;
  }
}

module.exports = new WhatsAppService();