/**
 * Nandi Traders - Central State Management & Reactive Store
 * Handles orders, godowns, dealers, fleet logistics, spot prices, and localStorage sync.
 */

const STORAGE_KEY = 'nandi_traders_business_v1';

/**
 * Extracts unique active cement brands from spot prices
 */
export function getActiveBrandsList(spotPrices = []) {
  return [...new Set((spotPrices || []).map(sp => sp && sp.brand).filter(Boolean))];
}

/**
 * Formats standard authorised distributor tagline
 */
export function computeDistributorTagline(spotPrices = []) {
  const brands = getActiveBrandsList(spotPrices);
  if (brands.length === 0) {
    return 'Authorised Cement Distributor';
  }
  return `Authorised Distributors: ${brands.join(' • ')}`;
}

/**
 * Checks if a tagline string matches the default or auto-generated distributor brand pattern
 */
export function isAutoDistributorTagline(tagline) {
  if (!tagline || typeof tagline !== 'string') return true;
  const t = tagline.trim();
  if (!t) return true;
  if (/^Authori[sz]ed\s+(Distributors?|Stockists?)/i.test(t)) return true;
  return false;
}

/**
 * Returns the low stock alert threshold (in bags) for a given cement brand and grade
 */
export function getBrandStockThreshold(brand, grade, settings) {
  if (!settings) return 50;
  let thresholds = settings.brandStockThresholds;
  if (typeof thresholds === 'string') {
    try {
      thresholds = JSON.parse(thresholds);
    } catch (_) {
      thresholds = {};
    }
  }
  thresholds = thresholds || {};
  const fullKey = `${brand || ''} ${grade || ''}`.trim();
  if (thresholds[fullKey] !== undefined && thresholds[fullKey] !== null && thresholds[fullKey] !== '') {
    const val = parseInt(thresholds[fullKey], 10);
    if (!isNaN(val) && val >= 0) return val;
  }
  if (brand && thresholds[brand] !== undefined && thresholds[brand] !== null && thresholds[brand] !== '') {
    const val = parseInt(thresholds[brand], 10);
    if (!isNaN(val) && val >= 0) return val;
  }
  const def = parseInt(settings.defaultStockThreshold, 10);
  return (!isNaN(def) && def >= 0) ? def : 50;
}

// Initial Clean Business State
const defaultSeedData = {
  settings: {
    companyName: 'CemSteax',
    tradeTagline: 'Authorised Distributors for ACC, Ramco, Priya & Zuari Cement',
    gstin: '29AAACV9821L1Z4',
    state: 'Karnataka',
    city: 'Bangalore',
    stateCode: '29-Karnataka',
    pan: 'AAACV9821L',
    email: 'billing@cemsteax.com',
    phone: '+91 80 2839 4410',
    address: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
    hsnCode: '2523',
    gstRate: 18, // 9% CGST + 9% SGST or 18% IGST
    currency: '₹',
    bankName: 'HDFC Bank',
    accountNumber: '50200084920199',
    ifscCode: 'HDFC0000240',
    branchName: 'Indiranagar Branch, Bangalore',
    termsAndConditions: '1. Goods once sold and unloaded at destination site will not be taken back.\n2. Cement bags must be stored in moisture-proof godowns 15cm above ground floor.\n3. Interest @ 18% p.a. will be levied on bills unpaid beyond agreed credit terms.\n4. All disputes subject to Bangalore jurisdiction only.',
    defaultStockThreshold: 50,
    brandStockThresholds: {
      'ACC Concrete+ OPC 53': 50,
      'ACC Suraksha PPC': 50,
      'ACC Gold Water Shield': 50,
      'Ramco Super Grade OPC 53': 50,
      'Ramco Supercrete PPC': 50,
      'Ramco Karthane OPC 43': 50,
      'Priya Super OPC 53': 50,
      'Priya Champion PPC': 50,
      'Zuari Cement OPC 53': 50,
      'Zuari Power PPC': 50
    }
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
      name: 'CemSteax (Main Shop)',
      location: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
      maxCapacityMT: 1000,
      currentStockMT: 0,
      manager: 'CemSteax',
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
          if (!remoteState.settings.state) {
            remoteState.settings.state = remoteState.settings.stateCode ? remoteState.settings.stateCode.replace(/^\d+[-–]\s*/, '').trim() : 'Karnataka';
          }
          if (!remoteState.settings.city) {
            remoteState.settings.city = 'Bangalore';
          }
          if (isAutoDistributorTagline(remoteState.settings.tradeTagline)) {
            remoteState.settings.tradeTagline = computeDistributorTagline(remoteState.spotPrices);
          }
          this.data = remoteState;
          this.saveState(false); // Don't loop
          this.notify();
          console.log('⚡ Connected to CemSteax SQLite backend');

          // Startup Cloud Drive Smart Sync: Catch up on any updates missed while this app was closed
          this.triggerStartupCloudSync();
        }
      }
    } catch (e) {
      console.warn('Backend offline or not reachable, running on local persistent state:', e.message);
    }
  }

  async triggerStartupCloudSync() {
    try {
      const license = this.data?.license || {};
      if (license.hasCloudBackup === false) return;

      const res = await fetch('/api/backup/smart-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isStartup: true })
      });
      if (!res.ok) return;

      const syncData = await res.json();
      if (syncData && syncData.success && syncData.synced && syncData.totalSynced > 0) {
        console.log(`[Cloud Sync] Updated ${syncData.totalSynced} missed records from Drive (${syncData.sourceFile})`);
        
        // Refresh local memory state with the newly merged records
        const freshRes = await fetch('/api/state');
        if (freshRes.ok) {
          const freshState = await freshRes.json();
          if (freshState && freshState.settings) {
            this.data = freshState;
            this.saveState(false);
            this.notify();
          }
        }

        if (typeof window.showToast === 'function') {
          const count = syncData.totalSynced;
          const label = count === 1 ? '1 missed record' : `${count} missed records`;
          window.showToast(`☁️ Google Drive: Synced ${label} (${syncData.sourceFile || 'latest backup'})`, 'success');
        }
      } else if (syncData && syncData.success) {
        console.log('[Cloud Sync] Database is up to date with Drive.');
      }
    } catch (err) {
      console.warn('[Cloud Sync] Startup sync skipped:', err.message);
    }
  }

  loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.settings) {
          if (!parsed.settings.state) {
            parsed.settings.state = parsed.settings.stateCode ? parsed.settings.stateCode.replace(/^\d+[-–]\s*/, '').trim() : 'Karnataka';
          }
          if (!parsed.settings.city) {
            parsed.settings.city = 'Bangalore';
          }
          if (isAutoDistributorTagline(parsed.settings.tradeTagline)) {
            parsed.settings.tradeTagline = computeDistributorTagline(parsed.spotPrices);
          }
        }
        return parsed;
      }
    } catch (e) {
      console.warn('Could not read localStorage:', e);
    }
    const seed = JSON.parse(JSON.stringify(defaultSeedData));
    if (seed && seed.settings) {
      seed.settings.tradeTagline = computeDistributorTagline(seed.spotPrices);
    }
    return seed;
  }

  getEffectiveTagline() {
    const s = (this.data && this.data.settings) || {};
    if (s.tradeTagline && !isAutoDistributorTagline(s.tradeTagline)) {
      return s.tradeTagline.trim();
    }
    return computeDistributorTagline((this.data && this.data.spotPrices) || []);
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
        return { success: false, error: 'Server did not return updated state.' };
      } else {
        const data = await res.json().catch(() => ({}));
        return { success: false, error: data.error || 'Reset authorization failed' };
      }
    } catch (e) {
      console.warn('Backend reset failed:', e);
      return { success: false, error: 'Cannot connect to server to reset data.' };
    }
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
    const newId = 'ORD-' + Date.now().toString().slice(-6) + Math.floor(100000 + Math.random() * 900000);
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

  async deleteOrder(orderId) {
    const order = (this.data.orders || []).find(o => o.id === orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    const totalAmt = parseFloat(order.totalAmount) || 0;
    const bags = parseInt(order.quantityBags, 10) || 0;
    const mt = parseFloat(order.quantityMT) || 0;
    const brandKey = `${order.brand} ${order.grade}`;
    const isCreditOrCheque = (order.paymentStatus || '').includes('Credit') || (order.paymentStatus || '').includes('Cheque');

    // 1. Remove from orders array
    this.data.orders = (this.data.orders || []).filter(o => o.id !== orderId);

    // 2. Reverse dealer balance if billed on credit/cheque
    if (isCreditOrCheque && order.dealerId) {
      const dealer = (this.data.dealers || []).find(d => d.id === order.dealerId);
      if (dealer) {
        dealer.outstandingBalance = Math.round(((dealer.outstandingBalance || 0) - totalAmt) * 100) / 100;
      }
    }

    // 3. Restore stock in local state
    if (order.godownId && order.godownId !== 'DIRECT_PLANT') {
      const godown = (this.data.godowns || []).find(g => g.id === order.godownId) || (this.data.godowns && this.data.godowns[0]);
      if (godown) {
        godown.currentStockMT = Math.round(((godown.currentStockMT || 0) + mt) * 100) / 100;
        if (godown.brands) {
          godown.brands[brandKey] = (godown.brands[brandKey] || 0) + bags;
        }
      }
    }

    // 4. Remove outward stock log
    const challanNo = 'CHL-' + order.id.replace('ORD-', '');
    this.data.stockLogs = (this.data.stockLogs || []).filter(l => l.challanNo !== challanNo);

    // 5. Release any truck
    if (this.data.fleet) {
      this.data.fleet.forEach(f => {
        if (f.currentOrderId === orderId) {
          f.status = 'Available';
          f.currentOrderId = null;
        }
      });
    }

    this.saveState();

    // Sync with backend
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      } else {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to cancel order on server');
      }
    } catch (e) {
      console.warn('Backend order delete error:', e);
      if (e.message && !e.message.includes('fetch')) {
        throw e;
      }
    }

    return order;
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
    if (!dealer) {
      throw new Error(`Dealer ID "${dealerId}" was not found in directory.`);
    }

    const amount = parseFloat(amountPaid);
    if (isNaN(amount) || amount <= 0) {
      throw new Error('Payment collection amount must be a valid number greater than ₹0.');
    }

    // Support advance payments without destroying credit balances
    dealer.outstandingBalance = (dealer.outstandingBalance || 0) - amount;

    if (!Array.isArray(this.data.payments)) {
      this.data.payments = [];
    }
    const localPay = {
      id: 'PAY-' + Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900),
      dealerId,
      dealerName: dealer.name,
      amount,
      paymentMode: paymentMode || 'RTGS / NEFT',
      referenceNo: referenceNo || 'N/A',
      paymentDate: new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString()
    };
    this.data.payments.unshift(localPay);

    this.saveState();

    // Sync with backend
    try {
      const res = await fetch(`/api/dealers/${dealerId}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, paymentMode, referenceNo })
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
      } else {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to record payment.');
      }
    } catch (e) {
      console.warn('Backend payment sync warning:', e);
      if (e.message && !e.message.includes('fetch')) {
        throw e;
      }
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
    if (newSettings && newSettings.tradeTagline !== undefined && isAutoDistributorTagline(newSettings.tradeTagline)) {
      newSettings.tradeTagline = computeDistributorTagline(this.data.spotPrices);
    }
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

  // --- Brand Stock Reminder Threshold Mutations ---
  async updateBrandStockThreshold(brand, grade, threshold) {
    const cleanBrand = String(brand || '').trim();
    const cleanGrade = String(grade || '').trim();
    const brandKey = `${cleanBrand} ${cleanGrade}`;
    const numThreshold = Math.max(0, parseInt(threshold, 10) || 0);

    if (!this.data.settings) this.data.settings = {};
    let thresholds = this.data.settings.brandStockThresholds;
    if (typeof thresholds === 'string') {
      try { thresholds = JSON.parse(thresholds); } catch (_) { thresholds = {}; }
    }
    thresholds = { ...(thresholds || {}), [brandKey]: numThreshold };
    this.data.settings.brandStockThresholds = thresholds;
    this.saveState();
    this.notify();

    return this.updateSettings({
      brandStockThresholds: JSON.stringify(thresholds)
    });
  }

  async updateAllBrandStockThresholds(numThreshold) {
    const threshold = Math.max(0, parseInt(numThreshold, 10) || 50);
    if (!this.data.settings) this.data.settings = {};
    const thresholds = {};
    (this.data.spotPrices || []).forEach(sp => {
      thresholds[`${sp.brand} ${sp.grade}`] = threshold;
    });
    this.data.settings.brandStockThresholds = thresholds;
    this.data.settings.defaultStockThreshold = threshold;
    this.saveState();
    this.notify();

    return this.updateSettings({
      defaultStockThreshold: threshold,
      brandStockThresholds: JSON.stringify(thresholds)
    });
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
    const numThreshold = Math.max(0, parseInt(brandData.threshold !== undefined ? brandData.threshold : 50, 10) || 50);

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

    // Auto-synchronize tradeTagline with updated active brands if not customized
    if (!this.data.settings) this.data.settings = {};
    if (isAutoDistributorTagline(this.data.settings.tradeTagline)) {
      this.data.settings.tradeTagline = computeDistributorTagline(this.data.spotPrices);
    }

    // Save custom reminder threshold
    let curThresholds = this.data.settings.brandStockThresholds;
    if (typeof curThresholds === 'string') {
      try { curThresholds = JSON.parse(curThresholds); } catch (_) { curThresholds = {}; }
    }
    curThresholds = { ...(curThresholds || {}), [brandKey]: numThreshold };
    this.data.settings.brandStockThresholds = curThresholds;

    this.saveState();

    try {
      const res = await fetch('/api/brands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: cleanBrand,
          grade: cleanGrade,
          price: numPrice,
          initialStock: numStock,
          threshold: numThreshold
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
    // Auto-synchronize tradeTagline with remaining active brands if not customized
    if (!this.data.settings) this.data.settings = {};
    if (isAutoDistributorTagline(this.data.settings.tradeTagline)) {
      this.data.settings.tradeTagline = computeDistributorTagline(this.data.spotPrices);
    }

    // Clean up threshold for deleted brand
    if (this.data.settings.brandStockThresholds) {
      let thresholds = this.data.settings.brandStockThresholds;
      if (typeof thresholds === 'string') {
        try { thresholds = JSON.parse(thresholds); } catch (_) { thresholds = {}; }
      }
      if (cleanGrade) {
        delete thresholds[`${cleanBrand} ${cleanGrade}`];
      } else {
        for (const k of Object.keys(thresholds)) {
          if (k.startsWith(cleanBrand)) delete thresholds[k];
        }
      }
      this.data.settings.brandStockThresholds = thresholds;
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
    const cleanName = (dealerData.name || '').trim();
    if (!cleanName) {
      throw new Error('Dealer company or legal name is required.');
    }

    const dup = (this.data.dealers || []).find(d => d.name.toLowerCase() === cleanName.toLowerCase());
    if (dup) {
      throw new Error(`A dealer with the name "${cleanName}" already exists (ID: ${dup.id}).`);
    }

    const dealerId = dealerData.id || 'DLR-' + Math.floor(100 + Math.random() * 900);
    const newDealer = {
      id: dealerId,
      name: cleanName,
      contactPerson: (dealerData.contactPerson || cleanName).trim(),
      type: dealerData.type || 'Sub-Dealer Retailer',
      phone: (dealerData.phone || '').trim(),
      city: (dealerData.city || 'Local').trim(),
      gstin: (dealerData.gstin || 'Unregistered').trim().toUpperCase(),
      creditLimit: Math.max(0, parseFloat(dealerData.creditLimit) || 0),
      outstandingBalance: 0,
      creditDays: Math.max(0, parseInt(dealerData.creditDays, 10) || 30),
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
          this.saveState(false);
          this.notify();
        }
      } else {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to save dealer on server.');
      }
    } catch (e) {
      console.warn('Backend dealer add warning:', e);
      if (e.message && !e.message.includes('fetch')) {
        throw e;
      }
    }
    return newDealer;
  }

  async updateDealer(dealerId, updatedData) {
    const dealer = (this.data.dealers || []).find(d => d.id === dealerId);
    if (!dealer) {
      throw new Error(`Dealer ID "${dealerId}" not found.`);
    }

    const cleanName = updatedData.name ? updatedData.name.trim() : dealer.name;
    if (!cleanName) {
      throw new Error('Dealer name cannot be empty.');
    }

    const dup = (this.data.dealers || []).find(d => d.id !== dealerId && d.name.toLowerCase() === cleanName.toLowerCase());
    if (dup) {
      throw new Error(`Another dealer already exists with the name "${cleanName}" (ID: ${dup.id}).`);
    }

    dealer.name = cleanName;
    dealer.contactPerson = updatedData.contactPerson ? updatedData.contactPerson.trim() : dealer.contactPerson;
    dealer.type = updatedData.type || dealer.type;
    dealer.phone = updatedData.phone ? updatedData.phone.trim() : dealer.phone;
    dealer.city = updatedData.city ? updatedData.city.trim() : dealer.city;
    dealer.gstin = updatedData.gstin ? updatedData.gstin.trim().toUpperCase() : dealer.gstin;
    dealer.creditLimit = Math.max(0, parseFloat(updatedData.creditLimit) || 0);
    dealer.creditDays = Math.max(0, parseInt(updatedData.creditDays, 10) || 30);
    dealer.rating = updatedData.rating || dealer.rating;

    // Propagate updated dealerName to orders and payments
    (this.data.orders || []).forEach(o => {
      if (o.dealerId === dealerId) o.dealerName = cleanName;
    });
    (this.data.payments || []).forEach(p => {
      if (p.dealerId === dealerId) p.dealerName = cleanName;
    });

    this.saveState();

    try {
      const res = await fetch(`/api/dealers/${dealerId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedData)
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
      } else {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to update dealer.');
      }
    } catch (e) {
      console.warn('Backend dealer update warning:', e);
      if (e.message && !e.message.includes('fetch')) {
        throw e;
      }
    }

    return dealer;
  }

  async deleteDealer(dealerId) {
    const dealer = (this.data.dealers || []).find(d => d.id === dealerId);
    if (dealer && dealer.outstandingBalance > 0) {
      throw new Error(`Cannot delete "${dealer.name}": active outstanding balance of ₹${Number(dealer.outstandingBalance).toLocaleString('en-IN')}. Please settle all dues first.`);
    }

    this.data.dealers = (this.data.dealers || []).filter(d => d.id !== dealerId);
    this.data.payments = (this.data.payments || []).filter(p => p.dealerId !== dealerId);
    this.saveState();

    try {
      const res = await fetch(`/api/dealers/${dealerId}`, { method: 'DELETE' });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
      } else {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to delete dealer.');
      }
    } catch (e) {
      console.warn('Backend dealer delete warning:', e);
      if (e.message && !e.message.includes('fetch')) {
        throw e;
      }
    }
  }

  async reconcileDealerBalances() {
    try {
      const res = await fetch('/api/dealers/reconcile', { method: 'POST' });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
          return body.results || [];
        }
      }
    } catch (e) {
      console.warn('Backend dealer balance reconciliation warning:', e);
    }
    return [];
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
      console.warn('Backend clear-data failed, proceeding with offline wipe:', e);
    }

    // Local fallback if offline
    this.data.orders = [];
    this.data.stockLogs = [];
    this.data.payments = [];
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


