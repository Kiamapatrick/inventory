const Item = require('../models/Item');
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const StockTransfer = require('../models/StockTransfer');

class VoiceCommandService {
  constructor() {
    this.commands = new Map();
    this.registerCommands();
  }

  registerCommands() {
    this.commands.set('stock_check', {
      patterns: [
        /check stock for (.+)/i,
        /how many (.+) (?:in stock|available)/i,
        /stock level (?:of |for )(.+)/i,
        /inventory (?:of |for )(.+)/i
      ],
      handler: this.handleStockCheck.bind(this),
      description: 'Check stock levels for an item'
    });

    this.commands.set('create_sale', {
      patterns: [
        /sell (\d+) (.+)/i,
        /record sale (\d+) (.+)/i,
        /make sale (\d+) (.+)/i
      ],
      handler: this.handleCreateSale.bind(this),
      description: 'Record a sale'
    });

    this.commands.set('add_stock', {
      patterns: [
        /add (\d+) (.+) (?:at |for )?(\d+)/i,
        /stock (\d+) (.+) (?:at |for )?(\d+)/i,
        /receive (\d+) (.+) (?:at |for )?(\d+)/i
      ],
      handler: this.handleAddStock.bind(this),
      description: 'Add stock to inventory'
    });

    this.commands.set('customer_balance', {
      patterns: [
        /balance (?:of |for )(.+)/i,
        /how much does (.+) owe/i,
        /customer balance (.+)/i
      ],
      handler: this.handleCustomerBalance.bind(this),
      description: 'Check customer balance'
    });

    this.commands.set('daily_report', {
      patterns: [
        /daily report/i,
        /today'?s (?:sales|report)/i,
        /how did we do today/i
      ],
      handler: this.handleDailyReport.bind(this),
      description: 'Get daily sales report'
    });

    this.commands.set('low_stock', {
      patterns: [
        /low stock/i,
        /what'?s running low/i,
        /items (?:running low|below threshold)/i
      ],
      handler: this.handleLowStock.bind(this),
      description: 'List low stock items'
    });

    this.commands.set('help', {
      patterns: [
        /help/i,
        /what can you do/i,
        /commands/i
      ],
      handler: this.handleHelp.bind(this),
      description: 'Show available commands'
    });
  }

  async processCommand(text, userId) {
    const normalized = text.toLowerCase().trim();
    
    for (const [name, cmd] of this.commands) {
      for (const pattern of cmd.patterns) {
        const match = normalized.match(pattern);
        if (match) {
          try {
            const result = await cmd.handler(match, userId);
            return {
              success: true,
              command: name,
              response: result
            };
          } catch (err) {
            return {
              success: false,
              command: name,
              response: `Error: ${err.message}`
            };
          }
        }
      }
    }

    return {
      success: false,
      command: null,
      response: `I didn't understand "${text}". Say "help" for available commands.`
    };
  }

  async handleStockCheck(match, userId) {
    const query = match[1].trim();
    const items = await Item.find({
      $or: [
        { name: { $regex: query, $options: 'i' } },
        { sku: { $regex: query, $options: 'i' } }
      ],
      status: 'in_stock'
    }).limit(10);

    if (!items.length) {
      return `No items found matching "${query}".`;
    }

    const grouped = {};
    items.forEach(item => {
      const key = `${item.name}|${item.size}`;
      if (!grouped[key]) grouped[key] = { name: item.name, size: item.size, count: 0, price: item.price };
      grouped[key].count++;
    });

    let response = `Stock check for "${query}":\n`;
    Object.values(grouped).forEach(g => {
      response += `• ${g.name} (${g.size}): ${g.count} units @ KES ${g.price.toLocaleString()}\n`;
    });
    return response.trim();
  }

  async handleCreateSale(match, userId) {
    const quantity = parseInt(match[1]);
    const query = match[2].trim();
    
    const items = await Item.find({
      name: { $regex: query, $options: 'i' },
      status: 'in_stock'
    }).limit(quantity);

    if (items.length < quantity) {
      return `Only ${items.length} items available for "${query}", requested ${quantity}.`;
    }

    return `Found ${items.length} ${query}(s) available. To complete sale, please use the web interface or specify customer details.`;
  }

  async handleAddStock(match, userId) {
    const quantity = parseInt(match[1]);
    const name = match[2].trim();
    const price = parseFloat(match[3]);
    
    return `To add ${quantity} ${name} at KES ${price}, please use the web interface to specify size and location.`;
  }

  async handleCustomerBalance(match, userId) {
    const query = match[1].trim();
    const customers = await Customer.find({
      $or: [
        { name: { $regex: query, $options: 'i' } },
        { phone: { $regex: query, $options: 'i' } }
      ]
    }).limit(5);

    if (!customers.length) {
      return `No customer found matching "${query}".`;
    }

    let response = `Customer balances:\n`;
    customers.forEach(c => {
      response += `• ${c.name} (${c.phone}): Balance KES ${c.balance.toLocaleString()} / Limit KES ${c.creditLimit.toLocaleString()}\n`;
    });
    return response.trim();
  }

  async handleDailyReport(match, userId) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const invoices = await Invoice.find({
      createdAt: { $gte: today, $lt: tomorrow },
      status: { $ne: 'cancelled' }
    });

    const totalSales = invoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const cashSales = invoices.filter(i => i.timsStatus !== 'pending').reduce((sum, inv) => sum + inv.totalAmount, 0);
    const creditSales = invoices.filter(i => i.timsStatus === 'pending').reduce((sum, inv) => sum + inv.totalAmount, 0);
    const invoiceCount = invoices.length;

    return `Today's Report (${today.toLocaleDateString('en-KE')}):\n` +
      `• Total Sales: KES ${totalSales.toLocaleString()}\n` +
      `• Cash Sales: KES ${cashSales.toLocaleString()}\n` +
      `• Credit Sales: KES ${creditSales.toLocaleString()}\n` +
      `• Invoices: ${invoiceCount}`;
  }

  async handleLowStock(match, userId) {
    const threshold = parseInt(process.env.DEFAULT_LOW_STOCK_THRESHOLD) || 10;
    const items = await Item.aggregate([
      { $match: { status: 'in_stock' } },
      { $group: { _id: { name: '$name', size: '$size' }, count: { $sum: 1 }, price: { $first: '$price' } } },
      { $match: { count: { $lte: threshold } } },
      { $sort: { count: 1 } },
      { $limit: 20 }
    ]);

    if (!items.length) {
      return 'No low stock items - all items above threshold!';
    }

    let response = `Low Stock Alert (threshold: ${threshold}):\n`;
    items.forEach((item, i) => {
      response += `${i + 1}. ${item._id.name} (${item._id.size}): ${item.count} units @ KES ${item.price.toLocaleString()}\n`;
    });
    return response.trim();
  }

  handleHelp(match, userId) {
    let response = 'Available voice commands:\n\n';
    for (const [name, cmd] of this.commands) {
      response += `• ${cmd.description}\n`;
    }
    response += '\nExample: "Check stock for Nike Air Max"';
    return response;
  }

  getCommandList() {
    return Array.from(this.commands.entries()).map(([name, cmd]) => ({
      name,
      description: cmd.description,
      examples: cmd.patterns.map(p => p.source.replace(/\\/g, ''))
    }));
  }
}

module.exports = new VoiceCommandService();