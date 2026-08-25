const africastalking = require('./africastalking');
const User = require('../models/User');
const Item = require('../models/Item');
const Customer = require('../models/Customer');
const StockTransfer = require('../models/StockTransfer');
const Location = require('../models/Location');

class UssdHandler {
  constructor() {
    this.sessions = new Map();
    this.sessionTimeout = 5 * 60 * 1000;
  }

  async handleRequest(req, res) {
    const { sessionId, serviceCode, phoneNumber, text, networkCode } = req.body;
    
    const session = this.getOrCreateSession(sessionId, phoneNumber);
    const input = text.split('*').filter(Boolean);
    const level = input.length;

    try {
      let response;
      
      if (level === 0) {
        response = this.mainMenu(phoneNumber);
      } else if (level === 1) {
        response = await this.handleMainMenu(input[0], session);
      } else if (level === 2) {
        response = await this.handleSubMenu(input[0], input[1], session);
      } else if (level === 3) {
        response = await this.handleAction(input[0], input[1], input[2], session);
      } else {
        response = africastalking.buildUssdResponse('Invalid selection. Please try again.', true);
      }

      res.set('Content-Type', 'text/plain');
      res.send(response.response);
    } catch (err) {
      console.error('USSD error:', err);
      res.set('Content-Type', 'text/plain');
      res.send(africastalking.buildUssdResponse('Service temporarily unavailable. Please try later.', true));
    }
  }

  getOrCreateSession(sessionId, phoneNumber) {
    const now = Date.now();
    if (!this.sessions.has(sessionId) || (now - this.sessions.get(sessionId).updatedAt) > this.sessionTimeout) {
      this.sessions.set(sessionId, {
        phoneNumber,
        state: 'main',
        data: {},
        updatedAt: now
      });
    }
    const session = this.sessions.get(sessionId);
    session.updatedAt = now;
    return session;
  }

  mainMenu(phoneNumber) {
    return africastalking.buildUssdResponse(
      `Welcome to StockOS\n` +
      `1. Check Stock\n` +
      `2. Record Sale\n` +
      `3. Stock Transfer\n` +
      `4. Customer Balance\n` +
      `5. Reports\n` +
      `6. Settings\n` +
      `0. Exit`
    );
  }

  async handleMainMenu(choice, session) {
    switch (choice) {
      case '1':
        return this.stockCheckMenu();
      case '2':
        return this.recordSaleMenu(session);
      case '3':
        return this.stockTransferMenu(session);
      case '4':
        return this.customerBalanceMenu(session);
      case '5':
        return this.reportsMenu();
      case '6':
        return this.settingsMenu();
      case '0':
        return africastalking.buildUssdResponse('Thank you for using StockOS. Goodbye!', true);
      default:
        return africastalking.buildUssdResponse('Invalid option. Please try again.\n' + this.getMainMenuText());
    }
  }

  getMainMenuText() {
    return `1. Check Stock\n2. Record Sale\n3. Stock Transfer\n4. Customer Balance\n5. Reports\n6. Settings\n0. Exit`;
  }

  stockCheckMenu() {
    return africastalking.buildUssdResponse(
      `Stock Check\n` +
      `1. Search by Name\n` +
      `2. Search by SKU\n` +
      `3. Low Stock Alerts\n` +
      `0. Back`
    );
  }

  async recordSaleMenu(session) {
    const locations = await Location.find({ isActive: true }).select('name code').lean();
    if (!locations.length) {
      return africastalking.buildUssdResponse('No active locations found.', true);
    }

    let menu = `Select Location:\n`;
    locations.forEach((loc, i) => {
      menu += `${i + 1}. ${loc.name}\n`;
    });
    menu += `0. Back`;

    session.data.locations = locations;
    session.state = 'sale_location';
    return africastalking.buildUssdResponse(menu);
  }

  stockTransferMenu(session) {
    return africastalking.buildUssdResponse(
      `Stock Transfer\n` +
      `1. Create Transfer\n` +
      `2. Pending Transfers\n` +
      `3. Receive Transfer\n` +
      `0. Back`
    );
  }

  async customerBalanceMenu(session) {
    return africastalking.buildUssdResponse(
      `Customer Balance\n` +
      `1. Search by Phone\n` +
      `2. Search by Name\n` +
      `0. Back`
    );
  }

  reportsMenu() {
    return africastalking.buildUssdResponse(
      `Reports\n` +
      `1. Today's Sales\n` +
      `2. Stock Summary\n` +
      `3. Top Selling Items\n` +
      `0. Back`
    );
  }

  settingsMenu() {
    return africastalking.buildUssdResponse(
      `Settings\n` +
      `1. Change PIN\n` +
      `2. Language\n` +
      `3. Notifications\n` +
      `0. Back`
    );
  }

  async handleSubMenu(mainChoice, subChoice, session) {
    if (mainChoice === '1') return this.handleStockCheck(subChoice, session);
    if (mainChoice === '2') return this.handleSaleLocation(subChoice, session);
    if (mainChoice === '3') return this.handleTransfer(subChoice, session);
    if (mainChoice === '4') return this.handleCustomerSearch(subChoice, session);
    if (mainChoice === '5') return this.handleReports(subChoice, session);
    return africastalking.buildUssdResponse('Invalid selection.', true);
  }

  async handleStockCheck(choice, session) {
    if (choice === '1') {
      return africastalking.buildUssdResponse('Enter item name to search:', false);
    } else if (choice === '2') {
      return africastalking.buildUssdResponse('Enter SKU:', false);
    } else if (choice === '3') {
      const items = await Item.find({ status: 'in_stock' })
        .populate('location')
        .limit(10)
        .lean();
      
      if (!items.length) {
        return africastalking.buildUssdResponse('No low stock items.', true);
      }

      let msg = 'Low Stock Items:\n';
      items.forEach((item, i) => {
        msg += `${i + 1}. ${item.name} (${item.size}) - ${item.sku}\n`;
      });
      msg += '0. Back';
      return africastalking.buildUssdResponse(msg);
    }
    return africastalking.buildUssdResponse('Invalid.', true);
  }

  async handleSaleLocation(choice, session) {
    const idx = parseInt(choice) - 1;
    if (idx >= 0 && idx < session.data.locations.length) {
      session.data.selectedLocation = session.data.locations[idx];
      session.state = 'sale_item';
      return africastalking.buildUssdResponse('Enter item name or SKU:');
    }
    return africastalking.buildUssdResponse('Invalid location.', true);
  }

  async handleTransfer(choice, session) {
    if (choice === '1') {
      return africastalking.buildUssdResponse('Transfer creation via web app only.', true);
    } else if (choice === '2') {
      const transfers = await StockTransfer.find({ 
        toLocation: session.data.selectedLocation?._id,
        status: { $in: ['requested', 'approved', 'dispatched'] }
      }).limit(5).lean();

      if (!transfers.length) return africastalking.buildUssdResponse('No pending transfers.', true);

      let msg = 'Pending Transfers:\n';
      transfers.forEach((t, i) => {
        msg += `${i + 1}. ${t.transferNumber} - ${t.items.length} items\n`;
      });
      msg += '0. Back';
      return africastalking.buildUssdResponse(msg);
    } else if (choice === '3') {
      return africastalking.buildUssdResponse('Receive via web app.', true);
    }
    return africastalking.buildUssdResponse('Invalid.', true);
  }

  async handleCustomerSearch(choice, session) {
    if (choice === '1') {
      return africastalking.buildUssdResponse('Enter customer phone:');
    } else if (choice === '2') {
      return africastalking.buildUssdResponse('Enter customer name:');
    }
    return africastalking.buildUssdResponse('Invalid.', true);
  }

  async handleReports(choice, session) {
    if (choice === '1') {
      return africastalking.buildUssdResponse('Sales report via web app.', true);
    } else if (choice === '2') {
      return africastalking.buildUssdResponse('Stock summary via web app.', true);
    } else if (choice === '3') {
      return africastalking.buildUssdResponse('Top items via web app.', true);
    }
    return africastalking.buildUssdResponse('Invalid.', true);
  }

  async handleAction(mainChoice, subChoice, actionChoice, session) {
    return africastalking.buildUssdResponse('Feature coming soon. Use web app for full functionality.', true);
  }
}

module.exports = new UssdHandler();