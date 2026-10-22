/**
 * Nandi Traders - Central State Management & Reactive Store
 * Handles orders, godowns, dealers, fleet logistics, spot prices, and localStorage sync.
 */

const STORAGE_KEY = 'nandi_traders_business_v1';

// Initial Clean Business State
const defaultSeedData = {
  settings: {
    companyName: 'Nandi Traders',
    tradeTagline: 'Authorised Distributors for ACC, Ramco, Priya & Zuari Cement',
    gstin: '29AAACV9821L1Z4',
    stateCode: '29-Karnataka',
    pan: 'AAACV9821L',
    email: 'billing@nanditraders.com',
    phone: '+91 80 2839 4410',
    address: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
    hsnCode: '2523',
    gstRate: 18, // 9% CGST + 9% SGST or 18% IGST
    currency: '₹',
    bankName: 'HDFC Bank',
    accountNumber: '50200084920199',
    ifscCode: 'HDFC0000240',
    branchName: 'Indiranagar Branch, Bangalore',
    termsAndConditions: '1. Goods once sold and unloaded at destination site will not be taken back.\n2. Cement bags must be stored in moisture-proof godowns 15cm above ground floor.\n3. Interest @ 18% p.a. will be levied on bills unpaid beyond agreed credit terms.\n4. All disputes subject to Bangalore jurisdiction only.'
  },
  spotPrices: [
    { brand: 'ACC', grade: 'Concrete+ OPC 53', price: 388, prevPrice: 383, change: '+1.31%' },
    { brand: 'ACC', grade: 'Suraksha PPC', price: 362, prevPrice: 359, change: '+0.84%' },
    { brand: 'ACC', grade: 'Gold Water Shield', price: 410, prevPrice: 408, change: '+0.49%' },
    { brand: 'Ramco', grade: 'Super Grade OPC 53', price: 392, prevPrice: 390, change: '+0.51%' },
    { brand: 'Ramco', grade: 'Supercrete PPC', price: 368, prevPrice: 364, change: '+1.10%' },
    { brand: 'Ramco', grade: 'Karthane OPC 43', price: 374, prevPrice: 375, change: '-0.27%' },
    { brand: 'Priya', grade: 'Super OPC 53', price: 378, prevPrice: 374, change: '+1.07%' },
    { brand: 'Priya', grade: 'Champion PPC', price: 352, prevPrice: 350, change: '+0.57%' },
    { brand: 'Zuari', grade: 'Cement OPC 53', price: 382, prevPrice: 379, change: '+0.79%' },
    { brand: 'Zuari', grade: 'Power PPC', price: 356, prevPrice: 358, change: '-0.56%' }
  ],
  godowns: [
    {
      id: 'GDN-001',
      name: 'Nandi Traders (Main Shop)',
      location: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
      maxCapacityMT: 1000,
      currentStockMT: 0,
      manager: 'Nandi Traders',
      phone: '+91 80 2839 4410',
      brands: {
        'ACC Concrete+ OPC 53': 0,
        'Ramco Super Grade OPC 53': 0,
        'Priya Super OPC 53': 0,
        'Zuari Cement OPC 53': 0,
        'ACC Suraksha PPC': 0,
        'Ramco Supercrete PPC': 0,
        'Priya Champion PPC': 0,
        'Zuari Power PPC': 0
      }
    }
  ],
  dealers: [],
  orders: [],
  fleet: [
    {
      id: 'FLT-01',
      truckNo: 'KA-01-AB-4450',
      transporter: 'Southern Heavy Haul Logistics',
      driverName: 'Manjunath Gowda',
      driverPhone: '+91 99880 12345',
      capacityMT: 40,
      currentOrder: null,
      status: 'Available',
      origin: 'Harbor Silo Depot',
      destination: 'Standing at Yard',
      eWayBill: 'N/A',
      progress: 0
    },
    {
      id: 'FLT-02',
      truckNo: 'KA-04-E-8812',
      transporter: 'Balaji Freightlines',
      driverName: 'Ramesh Yadav',
      driverPhone: '+91 98441 55678',
      capacityMT: 30,
      currentOrder: null,
      status: 'Available',
      origin: 'Central Railhead Yard',
      destination: 'Standing at Yard',
      eWayBill: 'N/A',
      progress: 0
    },
    {
      id: 'FLT-03',
      truckNo: 'KA-09-C-1980',
      transporter: 'Nandi Express Logistics',
      driverName: 'Sanjay Patil',
      driverPhone: '+91 97412 33490',
      capacityMT: 35,
      currentOrder: null,
      status: 'Available',
      origin: 'Central Railhead Yard',
      destination: 'Standing at Yard',
      eWayBill: 'N/A',
      progress: 0
    },
    {
      id: 'FLT-04',
      truckNo: 'KA-19-F-6710',
      transporter: 'Nandi Express Logistics',
      driverName: 'Girish Shetty',
      driverPhone: '+91 94481 99012',
      capacityMT: 45,
      currentOrder: null,
      status: 'Available',
      origin: 'North Highway Warehouse',
      destination: 'Standing at Yard',
      eWayBill: 'N/A',
      progress: 0
    }
  ],
  stockLogs: []
};

class StateStore {
  constructor() {
    this.listeners = [];
    this.data = this.loadState();
    // Asynchronously hydrate from SQLite backend
    this.syncWithBackend();
  }

  async syncWithBackend() {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const remoteState = await res.json();
        if (remoteState && remoteState.settings) {
          this.data = remoteState;
          this.saveState(false); // Don't loop
          this.notify();
          console.log('⚡ Connected to Nandi Traders SQLite backend');
        }
      }
    } catch (e) {
      console.warn('Backend offline or not reachable, running on local persistent state:', e.message);
    }
  }

  loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Could not read localStorage:', e);
    }
    return JSON.parse(JSON.stringify(defaultSeedData));
  }

  saveState(shouldNotify = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('Could not persist to localStorage:', e);
    }
    if (shouldNotify) {
      this.notify();
    }
  }

  async resetState(password = '') {
    try {
      const res = await fetch('/api/reset-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.state) {
          this.data = data.state;
          this.saveState();
          return { success: true };
        }
      } else {
        const data = await res.json().catch(() => ({}));
        return { success: false, error: data.error || 'Reset authorization failed' };
      }
    } catch (e) {
      console.warn('Backend reset failed:', e);
      return { success: false, error: 'Cannot connect to server to reset data.' };
    }
    this.data = JSON.parse(JSON.stringify(defaultSeedData));
    this.saveState();
    return { success: true };
  }

  getState() {
    return this.data;
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(fn => fn(this.data));
  }

  // --- Order Mutations ---
  async addOrder(orderData) {
    const newId = 'ORD-' + Math.floor(1000 + Math.random() * 9000);
    const orderDate = orderData.orderDate || new Date().toISOString().split('T')[0];
    const brandKey = `${orderData.brand} ${orderData.grade}`;

    // Check available stock if dispatched from shop
    if (orderData.godownId && orderData.godownId !== 'DIRECT_PLANT') {
      const godown = this.data.godowns.find(g => g.id === orderData.godownId) || this.data.godowns[0];
      const availableBags = (godown && godown.brands && godown.brands[brandKey]) || 0;
      if (orderData.quantityBags > availableBags) {
        throw new Error(`Insufficient stock in shop! Requested ${orderData.quantityBags} bags, but only ${availableBags} bags of ${brandKey} are available in stock.`);
      }
    }

    const order = {
      ...orderData,
      id: newId,
      orderDate
    };

    // Sync with SQLite backend first (preventing optimistic corruption)
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order)
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
        return body.order || order;
      } else {
        const errBody = await res.json().catch(() => ({ error: 'Order creation failed' }));
        throw new Error(errBody.error || 'Failed to create order on server');
      }
    } catch (e) {
      if (e.message && e.message !== 'Failed to fetch') {
        // Server rejected order with business validation
        throw e;
      }

      // Offline fallback: apply locally only when server is genuinely unreachable
      console.warn('Backend order sync unreachable, saving locally:', e);
      this.data.orders.unshift(order);

      if (order.godownId && order.godownId !== 'DIRECT_PLANT') {
        const godown = this.data.godowns.find(g => g.id === order.godownId);
        if (godown) {
          godown.currentStockMT = Math.max(0, godown.currentStockMT - order.quantityMT);
          if (godown.brands && godown.brands[brandKey]) {
            godown.brands[brandKey] = Math.max(0, godown.brands[brandKey] - order.quantityBags);
          }
        }
      }

      const isCreditOrCheque = (order.paymentStatus || '').includes('Credit') || (order.paymentStatus || '').includes('Cheque');
      if (isCreditOrCheque) {
        const dealer = this.data.dealers.find(d => d.id === order.dealerId);
        if (dealer) {
          dealer.outstandingBalance = (dealer.outstandingBalance || 0) + order.totalAmount;
        }
      }

      this.data.stockLogs.unshift({
        id: 'STK-' + Date.now().toString().slice(-4),
        date: order.orderDate,
        type: 'OUTWARD',
        godownId: order.godownId,
        brand: `${order.brand} ${order.grade}`,
        quantityBags: order.quantityBags,
        source: `Dispatched to ${order.dealerName} (${order.id})`,
        challanNo: 'CHL-' + order.id.replace('ORD-', '')
      });

      this.saveState();
      return order;
    }
  }

  async updateOrderStatus(orderId, nextStatus) {
    const order = this.data.orders.find(o => o.id === orderId);
    if (order) {
      order.status = nextStatus;
      this.saveState();

      // Sync with backend
      try {
        const res = await fetch(`/api/orders/${orderId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus })
        });
        if (res.ok) {
          const body = await res.json();
          if (body.state) {
            this.data = body.state;
            this.saveState();
          }
        }
      } catch (e) {
        console.warn('Backend sync failed, status updated locally:', e);
      }
    }
  }

  // --- Inventory Mutations ---
  async addInwardStock(payload) {
    const godown = this.data.godowns.find(g => g.id === payload.godownId);
    if (!godown) return;

    const bags = parseInt(payload.quantityBags, 10) || 0;
    const mt = bags / 20;

    godown.currentStockMT += mt;
    const brandKey = payload.brandKey;
    if (!godown.brands) godown.brands = {};
    godown.brands[brandKey] = (godown.brands[brandKey] || 0) + bags;

    this.data.stockLogs.unshift({
      id: 'STK-' + Date.now().toString().slice(-4),
      date: new Date().toISOString().split('T')[0],
      type: 'INWARD',
      godownId: godown.id,
      brand: brandKey,
      quantityBags: bags,
      source: payload.source || 'Plant Railhead Arrival',
      challanNo: payload.challanNo || 'INV-WH-' + Math.floor(1000 + Math.random() * 9000)
    });

    this.saveState();

    // Sync with backend
    try {
      const res = await fetch('/api/inventory/inward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      console.warn('Backend inward stock sync failed:', e);
    }
  }

  // --- Dealer Mutations ---
  async recordPayment(dealerId, amountPaid, paymentMode, referenceNo) {
    const dealer = this.data.dealers.find(d => d.id === dealerId);
    if (!dealer) return;

    const amount = parseFloat(amountPaid) || 0;
    dealer.outstandingBalance = Math.max(0, dealer.outstandingBalance - amount);

    this.saveState();

    // Sync with backend
    try {
      const res = await fetch(`/api/dealers/${dealerId}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amountPaid, paymentMode, referenceNo })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      console.warn('Backend payment sync failed:', e);
    }

    return dealer;
  }

  // --- Fleet Updates ---
  async assignTruck(orderId, truckNo, driverName, driverPhone) {
    const order = this.data.orders.find(o => o.id === orderId);
    if (!order) return;

    order.truckNo = truckNo;
    order.status = 'Confirmed';

    let truck = this.data.fleet.find(f => f.truckNo === truckNo);
    if (!truck) {
      truck = {
        id: 'FLT-' + (this.data.fleet.length + 1),
        truckNo,
        transporter: 'Contract Transporter',
        driverName: driverName || 'Driver',
        driverPhone: driverPhone || '+91 99000 11223',
        capacityMT: order.quantityMT,
        currentOrder: orderId,
        status: 'Dispatched',
        origin: 'Depot Yard',
        destination: order.dealerName,
        eWayBill: order.eWayBill,
        progress: 100
      };
      this.data.fleet.unshift(truck);
    } else {
      truck.currentOrder = orderId;
      truck.status = 'Dispatched';
      truck.destination = order.dealerName;
      truck.progress = 100;
    }

    this.saveState();

    // Sync with backend
    try {
      await fetch(`/api/fleet/${truck.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'Dispatched',
          progress: 100,
          currentOrder: orderId,
          destination: order.dealerName,
          eWayBill: order.eWayBill
        })
      });
    } catch (e) {
      console.warn('Backend fleet sync failed:', e);
    }
  }

  // --- Firm Settings Mutations ---
  async updateSettings(newSettings) {
    this.data.settings = { ...this.data.settings, ...newSettings };
    this.saveState();

    // Sync with backend
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings)
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      console.warn('Backend settings sync failed:', e);
    }
  }

  // --- Spot Prices (Depot Circular Rates) Mutations ---
  async updateSpotPrices(rates) {
    if (!Array.isArray(rates)) return;

    // Optimistically update local state for immediate UI feedback
    rates.forEach(r => {
      let item = this.data.spotPrices.find(sp => sp.brand === r.brand && sp.grade === r.grade);
      const newP = parseFloat(r.price);
      if (isNaN(newP) || newP <= 0) return;

      if (item) {
        const prevP = r.prevPrice !== undefined && !isNaN(parseFloat(r.prevPrice)) ? parseFloat(r.prevPrice) : item.price;
        const diff = newP - prevP;
        const pct = prevP > 0 ? ((diff / prevP) * 100).toFixed(2) : '0.00';
        item.prevPrice = prevP;
        item.price = newP;
        item.change = diff >= 0 ? `+${pct}%` : `${pct}%`;
      } else {
        this.data.spotPrices.push({
          brand: r.brand,
          grade: r.grade,
          price: newP,
          prevPrice: newP,
          change: '0.00%'
        });
      }
    });
    this.saveState();

    // Sync with SQLite backend
    try {
      const res = await fetch('/api/spot-prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rates })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
        return body;
      }
    } catch (e) {
      console.warn('Backend spot prices sync failed, persisted locally:', e);
    }
  }

  async updateBrandPrice(brand, grade, price) {
    const cleanBrand = String(brand || '').trim();
    const cleanGrade = String(grade || '').trim();
    const numPrice = parseFloat(price);

    if (!cleanBrand || !cleanGrade || isNaN(numPrice) || numPrice <= 0) {
      throw new Error('Valid cement brand, grade, and depot price (> 0) are required.');
    }

    const currentItem = (this.data.spotPrices || []).find(sp => sp.brand === cleanBrand && sp.grade === cleanGrade);
    const prevPrice = currentItem ? currentItem.price : numPrice;

    return await this.updateSpotPrices([{
      brand: cleanBrand,
      grade: cleanGrade,
      price: numPrice,
      prevPrice: prevPrice
    }]);
  }

  // --- Cement Brands Management Mutations ---
  async addBrand(brandData) {
    const cleanBrand = String(brandData.brand || '').trim();
    const cleanGrade = String(brandData.grade || '').trim();
    const numPrice = parseFloat(brandData.price) || 0;
    const numStock = Math.max(0, parseInt(brandData.initialStock, 10) || 0);

    if (!cleanBrand || !cleanGrade || numPrice <= 0) {
      throw new Error('Valid brand name, grade, and price (> 0) are required.');
    }

    const brandKey = `${cleanBrand} ${cleanGrade}`;
    const existingIndex = this.data.spotPrices.findIndex(sp => sp.brand === cleanBrand && sp.grade === cleanGrade);
    if (existingIndex >= 0) {
      this.data.spotPrices[existingIndex].price = numPrice;
    } else {
      this.data.spotPrices.push({
        brand: cleanBrand,
        grade: cleanGrade,
        price: numPrice,
        prevPrice: numPrice,
        change: '0.00%'
      });
    }

    if (this.data.godowns && this.data.godowns[0]) {
      if (!this.data.godowns[0].brands) this.data.godowns[0].brands = {};
      if (this.data.godowns[0].brands[brandKey] === undefined || numStock > 0) {
        this.data.godowns[0].brands[brandKey] = (this.data.godowns[0].brands[brandKey] || 0) + numStock;
      }
    }
    this.saveState();

    try {
      const res = await fetch('/api/brands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: cleanBrand,
          grade: cleanGrade,
          price: numPrice,
          initialStock: numStock
        })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
        return body;
      } else {
        const err = await res.json();
        throw new Error(err.error || 'Failed to register brand on backend');
      }
    } catch (e) {
      console.warn('Backend brand registration warning:', e);
      throw e;
    }
  }

  async deleteBrand(brand, grade = null) {
    const cleanBrand = String(brand || '').trim();
    const cleanGrade = grade ? String(grade).trim() : null;

    if (!cleanBrand) {
      throw new Error('Brand name is required to delete.');
    }

    if (cleanGrade) {
      const brandKey = `${cleanBrand} ${cleanGrade}`;
      this.data.spotPrices = this.data.spotPrices.filter(sp => !(sp.brand === cleanBrand && sp.grade === cleanGrade));
      if (this.data.godowns && this.data.godowns[0] && this.data.godowns[0].brands) {
        delete this.data.godowns[0].brands[brandKey];
      }
    } else {
      this.data.spotPrices = this.data.spotPrices.filter(sp => sp.brand !== cleanBrand);
      if (this.data.godowns && this.data.godowns[0] && this.data.godowns[0].brands) {
        for (const k of Object.keys(this.data.godowns[0].brands)) {
          if (k.startsWith(cleanBrand)) {
            delete this.data.godowns[0].brands[k];
          }
        }
      }
    }
    this.saveState();

    try {
      const res = await fetch('/api/brands', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand: cleanBrand, grade: cleanGrade })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
        return body;
      } else {
        const err = await res.json();
        throw new Error(err.error || 'Failed to delete brand on backend');
      }
    } catch (e) {
      console.warn('Backend brand deletion warning:', e);
      throw e;
    }
  }

  // --- Dealer Management ---
  async addDealer(dealerData) {
    const dealerId = dealerData.id || 'DLR-' + Math.floor(100 + Math.random() * 900);
    const newDealer = {
      id: dealerId,
      name: dealerData.name,
      contactPerson: dealerData.contactPerson || dealerData.name,
      type: dealerData.type || 'Sub-Dealer Retailer',
      phone: dealerData.phone || '',
      city: dealerData.city || 'Local',
      gstin: dealerData.gstin || 'Unregistered',
      creditLimit: parseFloat(dealerData.creditLimit) || 1000000,
      outstandingBalance: 0,
      creditDays: parseInt(dealerData.creditDays, 10) || 30,
      rating: dealerData.rating || 'A'
    };

    this.data.dealers.push(newDealer);
    this.saveState();

    try {
      const res = await fetch('/api/dealers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newDealer)
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      console.warn('Backend dealer sync failed, saved locally:', e);
    }
    return newDealer;
  }

  async deleteDealer(dealerId) {
    this.data.dealers = this.data.dealers.filter(d => d.id !== dealerId);
    this.saveState();

    try {
      const res = await fetch(`/api/dealers/${dealerId}`, { method: 'DELETE' });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      console.warn('Backend dealer delete failed, removed locally:', e);
    }
  }

  // --- Clear All Business Data (Clean Slate) ---
  async clearAllData(removeDealers = true, password = '') {
    try {
      const res = await fetch('/api/clear-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ removeDealers, password })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
          return { success: true };
        }
      } else {
        const body = await res.json().catch(() => ({}));
        return { success: false, error: body.error || 'Unauthorized passcode' };
      }
    } catch (e) {
      console.warn('Backend clear-data failed:', e);
      return { success: false, error: 'Cannot connect to server to clear data.' };
    }

    // Local fallback if offline
    this.data.orders = [];
    this.data.stockLogs = [];
    if (removeDealers) {
      this.data.dealers = [];
    } else {
      this.data.dealers.forEach(d => d.outstandingBalance = 0);
    }
    this.data.godowns.forEach(g => {
      g.currentStockMT = 0;
      if (g.brands) {
        Object.keys(g.brands).forEach(b => g.brands[b] = 0);
      }
    });
    this.data.fleet.forEach(f => {
      f.currentOrder = null;
      f.status = 'Available';
      f.progress = 0;
    });

    this.saveState();
    return { success: true };
  }
}

export const store = new StateStore();


