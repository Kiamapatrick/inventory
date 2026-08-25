const axios = require('axios');

const PAYSTACK_BASE = 'https://api.paystack.co';

class PaystackService {
  constructor() {
    this.secretKey = process.env.PAYSTACK_SECRET_KEY;
    this.publicKey = process.env.PAYSTACK_PUBLIC_KEY;
    this.webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET;

    if (!this.secretKey) {
      console.warn('Paystack secret key not configured');
    }
  }

  get headers() {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      'Content-Type': 'application/json'
    };
  }

  async initializeTransaction(data) {
    const payload = {
      email: data.email,
      amount: Math.round(data.amount * 100),
      currency: data.currency || 'KES',
      reference: data.reference,
      callback_url: data.callbackUrl,
      metadata: data.metadata || {},
      channels: data.channels || ['card', 'bank', 'ussd', 'qr', 'mobile_money'],
      ...(data.phone && { mobile_money: { phone: data.phone, provider: 'mpesa' } })
    };

    const response = await axios.post(
      `${PAYSTACK_BASE}/transaction/initialize`,
      payload,
      { headers: this.headers }
    );

    return response.data.data;
  }

  async verifyTransaction(reference) {
    const response = await axios.get(
      `${PAYSTACK_BASE}/transaction/verify/${reference}`,
      { headers: this.headers }
    );

    return response.data.data;
  }

  async verifyWebhookSignature(payload, signature) {
    const crypto = require('crypto');
    const hash = crypto
      .createHmac('sha512', this.webhookSecret)
      .update(payload)
      .digest('hex');
    return hash === signature;
  }

  formatAmountForPaystack(amount) {
    return Math.round(amount * 100);
  }

  formatAmountFromPaystack(amount) {
    return amount / 100;
  }
}

module.exports = new PaystackService();