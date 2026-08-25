const QRCode = require('qrcode');
const crypto = require('crypto');
const TimsSubmission = require('../../models/TimsSubmission');
const Invoice = require('../../models/Invoice');

class MockTimsAdapter {
  constructor() {
    this.etrSerial = process.env.TIMS_ETR_SERIAL || 'ETR123456';
    this.taxpayerPin = process.env.TIMS_TAXPAYER_PIN || 'A001234567X';
    this.businessName = process.env.TIMS_BUSINESS_NAME || 'StockOS Business';
    this.vatRate = parseInt(process.env.TIMS_VAT_RATE) || 16;
    this.invoiceCounter = 0;
  }

  async pairDevice() {
    await new Promise(resolve => setTimeout(resolve, 500));
    return {
      success: true,
      etrSerial: this.etrSerial,
      deviceId: `DEV_${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
      pairedAt: new Date(),
      certificate: `CERT_${crypto.randomBytes(16).toString('hex').toUpperCase()}`
    };
  }

  async submitInvoice(invoice) {
    this.invoiceCounter++;
    const timsInvoiceNumber = `TIM${new Date().getFullYear()}${String(this.invoiceCounter).padStart(6, '0')}`;
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const shouldFail = Math.random() < 0.05;
    
    if (shouldFail) {
      const errors = [
        'ETR device offline',
        'Invalid VAT calculation',
        'Duplicate invoice number',
        'Network timeout',
        'KRA server maintenance'
      ];
      throw new Error(errors[Math.floor(Math.random() * errors.length)]);
    }

    const invoiceData = this.formatInvoiceForTims(invoice, timsInvoiceNumber);
    const qrCodeData = this.generateQrCodeData(invoiceData);
    const qrCode = await QRCode.toDataURL(qrCodeData);

    return {
      success: true,
      timsInvoiceNumber,
      qrCode,
      qrCodeData,
      acknowledgedAt: new Date(),
      responseCode: '00',
      responseMessage: 'Invoice accepted',
      zimraReference: `ZIM_${crypto.randomBytes(8).toString('hex').toUpperCase()}`
    };
  }

  formatInvoiceForTims(invoice, timsInvoiceNumber) {
    const items = invoice.items.map((item, index) => ({
      itemSeq: index + 1,
      itemCode: item.sku || `ITEM_${index + 1}`,
      itemName: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatRate: item.vatRate,
      vatAmount: item.vatAmount,
      totalPrice: item.totalPrice,
      discount: 0
    }));

    const customer = invoice.customerId || {};
    return {
      invoiceType: 'SALE',
      invoiceNumber: timsInvoiceNumber,
      invoiceDate: invoice.createdAt || new Date(),
      sellerPin: this.taxpayerPin,
      sellerName: this.businessName,
      sellerAddress: 'Nairobi, Kenya',
      buyerPin: customer.kraPin || '',
      buyerName: customer.name || customer.businessName || 'Walk-in Customer',
      buyerAddress: customer.address || '',
      currency: invoice.currency,
      items,
      subtotal: invoice.subtotal,
      vatAmount: invoice.vatAmount,
      totalAmount: invoice.totalAmount,
      paymentMode: 'CREDIT',
      etrSerial: this.etrSerial
    };
  }

  generateQrCodeData(invoiceData) {
    const payload = {
      tin: invoiceData.sellerPin,
      inv: invoiceData.invoiceNumber,
      dt: invoiceData.invoiceDate.toISOString(),
      tt: invoiceData.totalAmount,
      vr: invoiceData.vatAmount,
      md: invoiceData.paymentMode
    };
    return JSON.stringify(payload);
  }

  async verifySubmission(timsInvoiceNumber) {
    await new Promise(resolve => setTimeout(resolve, 200));
    return {
      success: true,
      status: 'ACKNOWLEDGED',
      timsInvoiceNumber,
      verifiedAt: new Date()
    };
  }

  async getZReport(date) {
    await new Promise(resolve => setTimeout(resolve, 200));
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(23, 59, 59, 999);

    return {
      success: true,
      reportDate: date,
      etrSerial: this.etrSerial,
      totalSales: Math.floor(Math.random() * 500000) + 100000,
      totalVat: Math.floor(Math.random() * 80000) + 10000,
      totalInvoices: Math.floor(Math.random() * 100) + 10,
      cancelledInvoices: Math.floor(Math.random() * 5),
      generatedAt: new Date()
    };
  }
}

class KraTimsAdapter {
  constructor() {
    this.baseUrl = process.env.KRA_TIMS_API_URL || 'https://api.kra.go.ke/tims';
    this.apiKey = process.env.KRA_TIMS_API_KEY;
    this.etrSerial = process.env.TIMS_ETR_SERIAL;
  }

  get headers() {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      'X-ETR-Serial': this.etrSerial
    };
  }

  async pairDevice() {
    throw new Error('Real KRA TIMS adapter not implemented yet. Use mock mode.');
  }

  async submitInvoice(invoice) {
    throw new Error('Real KRA TIMS adapter not implemented yet. Use mock mode.');
  }

  async verifySubmission(timsInvoiceNumber) {
    throw new Error('Real KRA TIMS adapter not implemented yet. Use mock mode.');
  }

  async getZReport(date) {
    throw new Error('Real KRA TIMS adapter not implemented yet. Use mock mode.');
  }
}

function getAdapter() {
  const mode = process.env.TIMS_MODE || 'mock';
  if (mode === 'kra') {
    return new KraTimsAdapter();
  }
  return new MockTimsAdapter();
}

module.exports = { getAdapter, MockTimsAdapter, KraTimsAdapter };