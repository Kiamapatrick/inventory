const axios = require('axios');

const AT_BASE = 'https://api.africastalking.com/version1';

class AfricaTalkingService {
  constructor() {
    this.username = process.env.AT_USERNAME;
    this.apiKey = process.env.AT_API_KEY;
    this.senderId = process.env.AT_SENDER_ID || 'StockOS';
    this.ussdCode = process.env.AT_USSD_CODE || '*384*123#';
  }

  get headers() {
    return {
      'apiKey': this.apiKey,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json'
    };
  }

  async sendSMS(to, message, options = {}) {
    if (!this.username || !this.apiKey) {
      console.warn('Africa\'s Talking not configured');
      return { success: false, error: 'Not configured' };
    }

    const recipients = Array.isArray(to) ? to : [to];
    const formattedNumbers = recipients.map(n => this.formatPhoneNumber(n)).join(',');

    try {
      const params = new URLSearchParams();
      params.append('username', this.username);
      params.append('to', formattedNumbers);
      params.append('message', message);
      params.append('from', this.senderId);
      if (options.enqueue) params.append('enqueue', '1');
      if (options.retryDuration) params.append('retryDurationInHours', options.retryDuration);

      const response = await axios.post(`${AT_BASE}/messaging`, params, { headers: this.headers });
      return { success: true, data: response.data };
    } catch (err) {
      console.error('AT SMS error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async sendBulkSMS(messages) {
    const results = [];
    for (const msg of messages) {
      const result = await this.sendSMS(msg.to, msg.message, msg.options);
      results.push({ ...msg, result });
    }
    return results;
  }

  async createSubscription(shortCode, keyword, phoneNumber) {
    try {
      const params = new URLSearchParams();
      params.append('username', this.username);
      params.append('shortCode', shortCode);
      params.append('keyword', keyword);
      params.append('phoneNumber', this.formatPhoneNumber(phoneNumber));

      const response = await axios.post(`${AT_BASE}/subscription/create`, params, { headers: this.headers });
      return { success: true, data: response.data };
    } catch (err) {
      console.error('AT subscription error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async fetchSubscriptions(shortCode, keyword, lastReceivedId = 0) {
    try {
      const params = new URLSearchParams();
      params.append('username', this.username);
      params.append('shortCode', shortCode);
      params.append('keyword', keyword);
      params.append('lastReceivedId', lastReceivedId.toString());

      const response = await axios.post(`${AT_BASE}/subscription/fetch`, params, { headers: this.headers });
      return { success: true, data: response.data };
    } catch (err) {
      console.error('AT fetch subscriptions error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async sendPremiumSMS(to, message, shortCode, keyword, linkId, retryDuration = 1) {
    try {
      const params = new URLSearchParams();
      params.append('username', this.username);
      params.append('to', this.formatPhoneNumber(to));
      params.append('message', message);
      params.append('from', shortCode);
      params.append('keyword', keyword);
      params.append('linkId', linkId);
      params.append('retryDurationInHours', retryDuration.toString());

      const response = await axios.post(`${AT_BASE}/messaging/premium`, params, { headers: this.headers });
      return { success: true, data: response.data };
    } catch (err) {
      console.error('AT premium SMS error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
  }

  async getBalance() {
    try {
      const params = new URLSearchParams();
      params.append('username', this.username);

      const response = await axios.post(`${AT_BASE}/user/balance`, params, { headers: this.headers });
      return { success: true, data: response.data };
    } catch (err) {
      console.error('AT balance error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message };
    }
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
    return '+' + cleaned;
  }

  parseUssdRequest(body) {
    return {
      sessionId: body.sessionId,
      serviceCode: body.serviceCode,
      phoneNumber: this.formatPhoneNumber(body.phoneNumber),
      text: body.text || '',
      networkCode: body.networkCode
    };
  }

  buildUssdResponse(text, endSession = false) {
    return {
      response: endSession ? `END ${text}` : `CON ${text}`
    };
  }
}

module.exports = new AfricaTalkingService();