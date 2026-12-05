/**
 * Nandi Traders - Central State Management & Reactive Store
 * Handles orders, godowns, dealers, fleet logistics, spot prices, and localStorage sync.
 */

const STORAGE_KEY = 'nandi_traders_business_v1';

export function roundCurrency(amount) {
  return Math.round((Number(amount) || 0) * 100) / 100;
}

export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Resolves the effective GST % applied to an order, preferring the order's stored rate
 * or deriving it from taxable vs taxAmount for older records before falling back to settings.
 */
export function resolveOrderGstRate(order, settings = {}) {
  const orderGstNum = Number(order?.gstRate);
  if (order && order.gstRate !== undefined && order.gstRate !== null && order.gstRate !== '' && !isNaN(orderGstNum)) {
    return Math.max(0, orderGstNum);
  }
  const taxable = (parseFloat(order?.baseAmount) || 0) + (parseFloat(order?.freightAmount) || 0);
  const tax = parseFloat(order?.taxAmount) || 0;
  if (taxable > 0 && tax > 0) {
    return Math.round(((tax / taxable) * 100) * 100) / 100;
  }
  const parsedSettingsGst = Number(settings?.gstRate);
  if (settings && settings.gstRate !== undefined && settings.gstRate !== null && settings.gstRate !== '' && !isNaN(parsedSettingsGst)) {
    return Math.max(0, parsedSettingsGst);
  }
  return 18;
}

/**
 * Determines whether an order's paymentStatus accrues onto dealer credit receivables.
 * Matches server/db.js ledger accounting case-insensitively.
 */
export function isCreditOrderPaymentStatus(paymentStatus) {
  const ps = String(paymentStatus || '').toLowerCase();
  return ps.includes('credit') || ps.includes('cheque');
}

/**
 * Matches an order or payment record to a dealer strictly by dealerId when available,
 * falling back to dealerName only for legacy/offline records missing dealerId.
 */
export function matchesDealerRecord(record, dealerId, dealerName) {
  if (!record) return false;
  if (record.dealerId) return record.dealerId === dealerId;
  return Boolean(record.dealerName && dealerName && record.dealerName.toLowerCase() === dealerName.toLowerCase());
}

/**
 * Formats a Date object as local YYYY-MM-DD (avoiding UTC day shifts around midnight IST)
 */
export function getLocalDateStr(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isMobileReadOnly() {
  if (typeof window === 'undefined') return false;
  if (window.CEMSTEAX_FORCE_MOBILE_READONLY === true) return true;
  try {
    if (window.location && new URLSearchParams(window.location.search).get('mobile') === '1') {
      return true;
    }
  } catch (_) {}
  if (
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform()
  ) {
    return true;
  }
  const ua = navigator.userAgent || '';
  const isMobileUA = /Android|iPhone|iPad|iPod/i.test(ua);
  const isDesktopElectron = Boolean(window.desktopAPI || window.electronAPI || ua.includes('Electron'));
  if (
    isMobileUA &&
    !isDesktopElectron &&
    (!window.location.port || window.location.protocol === 'capacitor:' || window.location.protocol === 'file:')
  ) {
    return true;
  }
  return false;
}

if (typeof window !== 'undefined') {
  window.isMobileReadOnly = isMobileReadOnly;
  window.escapeHTML = escapeHTML;
}

function isNativeMobileApp() {
  return isMobileReadOnly();
}

function isOfflineOrMissingApiResponse(res) {
  if (!res) return true;
  const ct = (res.headers?.get('content-type') || '').toLowerCase();
  return res.status === 404 && !ct.includes('application/json');
}

function isNetworkFailure(err) {
  if (!err) return false;
  if (err.isOfflineFallback === true) return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed')
  );
}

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
  stockLogs: [],
  payments: []
};

class StateStore {
  constructor() {
    this.listeners = [];
    this.data = this.loadState();
    // Asynchronously hydrate from SQLite backend
    this.syncWithBackend();
  }

  async syncWithBackend() {
    if (isNativeMobileApp()) return;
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
      const settings = this.data?.settings || {};
      if (settings.cloudStartupSyncEnabled === 'false') return;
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
    if (isNativeMobileApp() && !localStorage.getItem('cemsteax_mobile_last_sync')) {
      const cleanMobile = JSON.parse(JSON.stringify(defaultSeedData));
      cleanMobile.spotPrices = [];
      cleanMobile.godowns = [];
      cleanMobile.dealers = [];
      cleanMobile.orders = [];
      cleanMobile.fleet = [];
      cleanMobile.stockLogs = [];
      cleanMobile.payments = [];
      cleanMobile.settings.brandStockThresholds = {};
      cleanMobile.settings.companyName = 'CemSteax';
      cleanMobile.settings.tradeTagline = 'Connect Google Drive in Settings to view shop status';
      return cleanMobile;
    }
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

  assertWritable() {
    if (isMobileReadOnly()) {
      throw new Error('Mobile Status Viewer is read-only. Make edits on your Desktop app and open the latest Drive backup file.');
    }
  }

  hydrateReadOnlySnapshot(snapshotData) {
    if (!snapshotData || typeof snapshotData !== 'object') {
      throw new Error('Invalid backup snapshot data.');
    }
    const normalized = {
      ...JSON.parse(JSON.stringify(defaultSeedData)),
      ...snapshotData,
      settings: {
        ...(defaultSeedData.settings || {}),
        ...(snapshotData.settings || {})
      },
      godowns: Array.isArray(snapshotData.godowns) && snapshotData.godowns.length > 0
        ? snapshotData.godowns
        : JSON.parse(JSON.stringify(defaultSeedData.godowns)),
      dealers: Array.isArray(snapshotData.dealers) ? snapshotData.dealers : [],
      orders: Array.isArray(snapshotData.orders) ? snapshotData.orders : [],
      fleet: Array.isArray(snapshotData.fleet) ? snapshotData.fleet : [],
      stockLogs: Array.isArray(snapshotData.stockLogs) ? snapshotData.stockLogs : [],
      payments: Array.isArray(snapshotData.payments) ? snapshotData.payments : [],
      spotPrices: Array.isArray(snapshotData.spotPrices) ? snapshotData.spotPrices : []
    };
    if (!normalized.settings.state) {
      normalized.settings.state = normalized.settings.stateCode
        ? normalized.settings.stateCode.replace(/^\d+[-–]\s*/, '').trim()
        : 'Karnataka';
    }
    if (!normalized.settings.city) {
      normalized.settings.city = 'Bangalore';
    }
    if (isAutoDistributorTagline(normalized.settings.tradeTagline)) {
      normalized.settings.tradeTagline = computeDistributorTagline(normalized.spotPrices);
    }
    this.data = normalized;
    this.saveState(false);
    this.notify();
    return this.data;
  }

  async resetState(password = '') {
    this.assertWritable();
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
    this.assertWritable();
    const newId = 'ORD-' + Date.now().toString().slice(-6) + Math.floor(100000 + Math.random() * 900000);
    const orderDate = orderData.orderDate || getLocalDateStr();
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
      if (isNativeMobileApp()) {
        const offlineErr = new Error('Native mobile offline mode');
        offlineErr.isOfflineFallback = true;
        throw offlineErr;
      }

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
      } else if (isOfflineOrMissingApiResponse(res)) {
        const offlineErr = new Error('Offline / static server fallback');
        offlineErr.isOfflineFallback = true;
        throw offlineErr;
      } else {
        const errBody = await res.json().catch(() => ({ error: 'Order creation failed' }));
        throw new Error(errBody.error || 'Failed to create order on server');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        // Server rejected order with business validation or license guard
        throw e;
      }

      // Offline fallback: apply locally only when server is genuinely unreachable
      console.warn('Backend order sync unreachable, saving locally:', e);
      if (!order.dealerId && order.dealerName) {
        const cleanName = order.dealerName.trim();
        let dealer = (this.data.dealers || []).find(d => d.name.toLowerCase() === cleanName.toLowerCase());
        if (!dealer) {
          const parsedTerms = parseInt(orderData.paymentTermsDays, 10);
          dealer = {
            id: 'DLR-' + Math.floor(100 + Math.random() * 900),
            name: cleanName,
            contactPerson: cleanName,
            type: 'Sub-Dealer Retailer',
            phone: (orderData.dealerPhone || '').trim(),
            city: 'Local',
            gstin: 'Unregistered',
            creditLimit: 500000,
            outstandingBalance: 0,
            creditDays: isNaN(parsedTerms) ? 30 : Math.max(0, parsedTerms),
            rating: 'A'
          };
          if (!Array.isArray(this.data.dealers)) this.data.dealers = [];
          this.data.dealers.push(dealer);
        }
        order.dealerId = dealer.id;
      }

      this.data.orders.unshift(order);

      if (order.godownId && order.godownId !== 'DIRECT_PLANT') {
        const godown = this.data.godowns.find(g => g.id === order.godownId);
        if (godown) {
          if (!godown.brands) godown.brands = {};
          godown.brands[brandKey] = Math.max(0, (godown.brands[brandKey] || 0) - order.quantityBags);
          const totalBags = Object.values(godown.brands).reduce((sum, b) => sum + (parseInt(b, 10) || 0), 0);
          godown.currentStockMT = Math.round((totalBags / 20) * 100) / 100;
        }
      }

      const isCreditOrCheque = isCreditOrderPaymentStatus(order.paymentStatus);
      if (isCreditOrCheque) {
        const dealer = this.data.dealers.find(d => d.id === order.dealerId);
        if (dealer) {
          dealer.outstandingBalance = roundCurrency((dealer.outstandingBalance || 0) + order.totalAmount);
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
    this.assertWritable();
    const order = this.data.orders.find(o => o.id === orderId);
    if (!order) return;

    const prevData = JSON.parse(JSON.stringify(this.data));
    order.status = nextStatus;
    this.saveState();

    // Sync with backend
    try {
      if (isNativeMobileApp()) return;
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to update order status on server');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend sync failed, status updated locally:', e);
    }
  }

  async deleteOrder(orderId) {
    this.assertWritable();
    const order = (this.data.orders || []).find(o => o.id === orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    const prevData = JSON.parse(JSON.stringify(this.data));
    const totalAmt = parseFloat(order.totalAmount) || 0;
    const bags = parseInt(order.quantityBags, 10) || 0;
    const brandKey = `${order.brand} ${order.grade}`;
    const isCreditOrCheque = isCreditOrderPaymentStatus(order.paymentStatus);

    // 1. Remove from orders array
    this.data.orders = (this.data.orders || []).filter(o => o.id !== orderId);

    // 2. Reverse dealer balance if billed on credit/cheque
    if (isCreditOrCheque && order.dealerId) {
      const dealer = (this.data.dealers || []).find(d => d.id === order.dealerId);
      if (dealer) {
        dealer.outstandingBalance = roundCurrency((dealer.outstandingBalance || 0) - totalAmt);
      }
    }

    // 3. Restore stock in local state
    if (order.godownId && order.godownId !== 'DIRECT_PLANT') {
      const godown = (this.data.godowns || []).find(g => g.id === order.godownId) || (this.data.godowns && this.data.godowns[0]);
      if (godown) {
        if (!godown.brands) godown.brands = {};
        godown.brands[brandKey] = (godown.brands[brandKey] || 0) + bags;
        const totalBags = Object.values(godown.brands).reduce((sum, b) => sum + (parseInt(b, 10) || 0), 0);
        godown.currentStockMT = Math.round((totalBags / 20) * 100) / 100;
      }
    }

    // 4. Remove outward stock log
    const challanNo = 'CHL-' + order.id.replace('ORD-', '');
    this.data.stockLogs = (this.data.stockLogs || []).filter(l => l.challanNo !== challanNo);

    // 5. Release any truck
    if (this.data.fleet) {
      this.data.fleet.forEach(f => {
        if (f.currentOrder === orderId || f.currentOrderId === orderId) {
          f.status = 'Available';
          f.currentOrder = null;
          f.currentOrderId = null;
          f.destination = 'Standing at Yard';
          f.eWayBill = 'N/A';
          f.progress = 0;
        }
      });
    }

    this.saveState();

    // Sync with backend
    try {
      if (isNativeMobileApp()) return order;
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to cancel order on server');
      }
    } catch (e) {
      console.warn('Backend order delete error:', e);
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
    }

    return order;
  }

  // --- Inventory Mutations ---
  async addInwardStock(payload) {
    this.assertWritable();
    const godown = this.data.godowns.find(g => g.id === payload.godownId);
    if (!godown) throw new Error('Selected godown not found.');

    const bags = parseInt(payload.quantityBags, 10) || 0;
    if (bags <= 0) throw new Error('Inward quantity must be greater than 0 bags.');

    const prevData = JSON.parse(JSON.stringify(this.data));
    const brandKey = payload.brandKey;
    if (!godown.brands) godown.brands = {};
    godown.brands[brandKey] = (godown.brands[brandKey] || 0) + bags;
    const totalBags = Object.values(godown.brands).reduce((sum, b) => sum + (parseInt(b, 10) || 0), 0);
    godown.currentStockMT = Math.round((totalBags / 20) * 100) / 100;

    this.data.stockLogs.unshift({
      id: 'STK-' + Date.now().toString().slice(-4),
      date: getLocalDateStr(),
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
      if (isNativeMobileApp()) return;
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to add inward stock on server');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend inward stock sync failed:', e);
    }
  }

  // --- Dealer Mutations ---
  async recordPayment(dealerId, amountPaid, paymentMode, referenceNo) {
    this.assertWritable();
    const dealer = this.data.dealers.find(d => d.id === dealerId);
    if (!dealer) {
      throw new Error(`Dealer ID "${dealerId}" was not found in directory.`);
    }

    const amount = parseFloat(amountPaid);
    if (isNaN(amount) || amount <= 0) {
      throw new Error('Payment collection amount must be a valid number greater than ₹0.');
    }

    const prevData = JSON.parse(JSON.stringify(this.data));

    // Support advance payments without destroying credit balances
    dealer.outstandingBalance = Math.round(((dealer.outstandingBalance || 0) - amount) * 100) / 100;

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
      paymentDate: getLocalDateStr(),
      createdAt: new Date().toISOString()
    };
    this.data.payments.unshift(localPay);

    this.saveState();

    // Sync with backend
    try {
      if (isNativeMobileApp()) return dealer;
      const res = await fetch(`/api/dealers/${encodeURIComponent(dealerId)}/payment`, {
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to record payment.');
      }
    } catch (e) {
      console.warn('Backend payment sync warning:', e);
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
    }

    return dealer;
  }

  // --- Fleet Updates ---
  async assignTruck(orderId, truckNo, driverName, driverPhone) {
    this.assertWritable();
    const order = this.data.orders.find(o => o.id === orderId);
    if (!order) return;

    const prevData = JSON.parse(JSON.stringify(this.data));

    order.truckNo = truckNo;
    const prevOrderStatus = order.status;
    if (!order.status || order.status === 'Pending') {
      order.status = 'Confirmed';
    }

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
      truck.eWayBill = order.eWayBill;
      truck.progress = 100;
    }

    this.saveState();

    // Sync with backend
    try {
      if (isNativeMobileApp()) return;
      const fleetRes = await fetch(`/api/fleet/${encodeURIComponent(truck.id)}/status`, {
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
      if (!fleetRes.ok && !isOfflineOrMissingApiResponse(fleetRes)) {
        const errBody = await fleetRes.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to assign truck on server');
      }

      if (prevOrderStatus !== order.status) {
        const ordRes = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: order.status })
        });
        if (!ordRes.ok && !isOfflineOrMissingApiResponse(ordRes)) {
          const errBody = await ordRes.json().catch(() => ({}));
          throw new Error(errBody.error || 'Failed to update order status on server');
        }
        if (ordRes.ok) {
          const body = await ordRes.json();
          if (body.state) {
            this.data = body.state;
            this.saveState();
          }
        }
      } else if (fleetRes.ok) {
        const body = await fleetRes.json();
        if (body.state) {
          this.data = body.state;
          this.saveState();
        }
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend fleet sync failed:', e);
    }
  }

  // --- Firm Settings Mutations ---
  async updateSettings(newSettings) {
    this.assertWritable();
    const prevData = JSON.parse(JSON.stringify(this.data));
    if (newSettings && newSettings.tradeTagline !== undefined && isAutoDistributorTagline(newSettings.tradeTagline)) {
      newSettings.tradeTagline = computeDistributorTagline(this.data.spotPrices);
    }
    this.data.settings = { ...this.data.settings, ...newSettings };
    this.saveState();

    // Sync with backend
    try {
      if (isNativeMobileApp()) return;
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to update firm settings on server');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend settings sync failed:', e);
    }
  }

  // --- Brand Stock Reminder Threshold Mutations ---
  async updateBrandStockThreshold(brand, grade, threshold) {
    const cleanBrand = String(brand || '').trim();
    const cleanGrade = String(grade || '').trim();
    const brandKey = `${cleanBrand} ${cleanGrade}`;
    const parsedThreshold = parseInt(threshold, 10);
    const numThreshold = isNaN(parsedThreshold) ? 0 : Math.max(0, parsedThreshold);

    if (!this.data.settings) this.data.settings = {};
    let thresholds = this.data.settings.brandStockThresholds;
    if (typeof thresholds === 'string') {
      try { thresholds = JSON.parse(thresholds); } catch (_) { thresholds = {}; }
    }
    thresholds = { ...(thresholds || {}), [brandKey]: numThreshold };
    this.data.settings.brandStockThresholds = thresholds;
    this.saveState(false);

    return this.updateSettings({
      brandStockThresholds: JSON.stringify(thresholds)
    });
  }

  async updateAllBrandStockThresholds(numThreshold) {
    const parsedThreshold = parseInt(numThreshold, 10);
    const threshold = isNaN(parsedThreshold) ? 50 : Math.max(0, parsedThreshold);
    if (!this.data.settings) this.data.settings = {};
    const thresholds = {};
    (this.data.spotPrices || []).forEach(sp => {
      thresholds[`${sp.brand} ${sp.grade}`] = threshold;
    });
    this.data.settings.brandStockThresholds = thresholds;
    this.data.settings.defaultStockThreshold = threshold;
    this.saveState(false);

    return this.updateSettings({
      defaultStockThreshold: threshold,
      brandStockThresholds: JSON.stringify(thresholds)
    });
  }

  // --- Spot Prices (Depot Circular Rates) Mutations ---
  async updateSpotPrices(rates) {
    this.assertWritable();
    if (!Array.isArray(rates)) return;

    const prevData = JSON.parse(JSON.stringify(this.data));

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
      if (isNativeMobileApp()) return { success: true, spotPrices: this.data.spotPrices };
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to update spot prices on server');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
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
    this.assertWritable();
    const cleanBrand = String(brandData.brand || '').trim();
    const cleanGrade = String(brandData.grade || '').trim();
    const numPrice = parseFloat(brandData.price) || 0;
    const numStock = Math.max(0, parseInt(brandData.initialStock, 10) || 0);

    if (!cleanBrand || !cleanGrade || numPrice <= 0) {
      throw new Error('Valid brand name, grade, and price (> 0) are required.');
    }

    const prevData = JSON.parse(JSON.stringify(this.data));
    const brandKey = `${cleanBrand} ${cleanGrade}`;
    const parsedTh = parseInt(brandData.threshold, 10);
    const numThreshold = isNaN(parsedTh) ? 50 : Math.max(0, parsedTh);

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
      const totalBags = Object.values(this.data.godowns[0].brands).reduce((sum, b) => sum + (parseInt(b, 10) || 0), 0);
      this.data.godowns[0].currentStockMT = Math.round((totalBags / 20) * 100) / 100;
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
      if (isNativeMobileApp()) return { success: true };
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to register brand on backend');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend brand registration offline fallback:', e);
    }
    return { success: true };
  }

  async deleteBrand(brand, grade = null) {
    this.assertWritable();
    const cleanBrand = String(brand || '').trim();
    const cleanGrade = grade ? String(grade).trim() : null;

    if (!cleanBrand) {
      throw new Error('Brand name is required to delete.');
    }

    const prevData = JSON.parse(JSON.stringify(this.data));

    let keysToDelete = [];
    if (cleanGrade) {
      keysToDelete = [`${cleanBrand} ${cleanGrade}`];
      this.data.spotPrices = this.data.spotPrices.filter(sp => !(sp.brand === cleanBrand && sp.grade === cleanGrade));
    } else {
      keysToDelete = this.data.spotPrices
        .filter(sp => sp.brand === cleanBrand)
        .map(sp => `${sp.brand} ${sp.grade}`);
      this.data.spotPrices = this.data.spotPrices.filter(sp => sp.brand !== cleanBrand);
    }

    const keySet = new Set(keysToDelete);
    (this.data.godowns || []).forEach(g => {
      if (g && g.brands) {
        keySet.forEach(k => delete g.brands[k]);
        const totalBags = Object.values(g.brands).reduce((sum, b) => sum + (parseInt(b, 10) || 0), 0);
        g.currentStockMT = Math.round((totalBags / 20) * 100) / 100;
      }
    });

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
      keySet.forEach(k => delete thresholds[k]);
      this.data.settings.brandStockThresholds = thresholds;
    }
    this.saveState();

    try {
      if (isNativeMobileApp()) return { success: true };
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to delete brand on backend');
      }
    } catch (e) {
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
      console.warn('Backend brand deletion offline fallback:', e);
    }
    return { success: true };
  }

  // --- Dealer Management ---
  async addDealer(dealerData) {
    this.assertWritable();
    const cleanName = (dealerData.name || '').trim();
    if (!cleanName) {
      throw new Error('Dealer company or legal name is required.');
    }

    const dup = (this.data.dealers || []).find(d => d.name.toLowerCase() === cleanName.toLowerCase());
    if (dup) {
      throw new Error(`A dealer with the name "${cleanName}" already exists (ID: ${dup.id}).`);
    }

    const prevData = JSON.parse(JSON.stringify(this.data));
    const parsedDays = parseInt(dealerData.creditDays, 10);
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
      creditDays: isNaN(parsedDays) ? 30 : Math.max(0, parsedDays),
      rating: dealerData.rating || 'A'
    };

    this.data.dealers.push(newDealer);
    this.saveState();

    try {
      if (isNativeMobileApp()) return newDealer;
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to save dealer on server.');
      }
    } catch (e) {
      console.warn('Backend dealer add warning:', e);
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
    }
    return newDealer;
  }

  async updateDealer(dealerId, updatedData) {
    this.assertWritable();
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

    const prevData = JSON.parse(JSON.stringify(this.data));
    const parsedDays = parseInt(updatedData.creditDays, 10);

    dealer.name = cleanName;
    dealer.contactPerson = updatedData.contactPerson ? updatedData.contactPerson.trim() : dealer.contactPerson;
    dealer.type = updatedData.type || dealer.type;
    dealer.phone = updatedData.phone !== undefined ? String(updatedData.phone).trim() : dealer.phone;
    dealer.city = updatedData.city ? updatedData.city.trim() : dealer.city;
    dealer.gstin = updatedData.gstin !== undefined
      ? (String(updatedData.gstin).trim().toUpperCase() || 'Unregistered')
      : dealer.gstin;
    dealer.creditLimit = Math.max(0, parseFloat(updatedData.creditLimit) || 0);
    dealer.creditDays = isNaN(parsedDays) ? (dealer.creditDays ?? 30) : Math.max(0, parsedDays);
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
      if (isNativeMobileApp()) return dealer;
      const res = await fetch(`/api/dealers/${encodeURIComponent(dealerId)}`, {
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
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to update dealer.');
      }
    } catch (e) {
      console.warn('Backend dealer update warning:', e);
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
    }

    return dealer;
  }

  async deleteDealer(dealerId) {
    this.assertWritable();
    const dealer = (this.data.dealers || []).find(d => d.id === dealerId);
    const bal = dealer ? roundCurrency(dealer.outstandingBalance) : 0;
    if (dealer && bal > 0) {
      throw new Error(`Cannot delete "${dealer.name}": active outstanding balance of ₹${Number(bal).toLocaleString('en-IN')}. Please settle all dues first.`);
    }
    if (dealer && bal < 0) {
      throw new Error(`Cannot delete "${dealer.name}": active advance credit balance of ₹${Number(Math.abs(bal)).toLocaleString('en-IN')}. Please settle or adjust the advance balance first.`);
    }

    const prevData = JSON.parse(JSON.stringify(this.data));

    this.data.dealers = (this.data.dealers || []).filter(d => d.id !== dealerId);
    this.data.payments = (this.data.payments || []).filter(p => p.dealerId !== dealerId);
    this.saveState();

    try {
      if (isNativeMobileApp()) return;
      const res = await fetch(`/api/dealers/${encodeURIComponent(dealerId)}`, { method: 'DELETE' });
      if (res.ok) {
        const body = await res.json();
        if (body.state) {
          this.data = body.state;
          this.saveState(false);
          this.notify();
        }
      } else if (!isOfflineOrMissingApiResponse(res)) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Server failed to delete dealer.');
      }
    } catch (e) {
      console.warn('Backend dealer delete warning:', e);
      if (!isNetworkFailure(e)) {
        this.data = prevData;
        this.saveState();
        throw e;
      }
    }
  }

  async reconcileDealerBalances() {
    if (isNativeMobileApp()) {
      throw new Error('Dealer balance reconciliation requires connection to the Desktop SQLite server.');
    }
    const res = await fetch('/api/dealers/reconcile', { method: 'POST' });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Reconciliation failed (HTTP ${res.status})`);
    }
    const body = await res.json();
    if (body.state) {
      this.data = body.state;
      this.saveState(false);
      this.notify();
      return body.results || [];
    }
    return [];
  }

  // --- Clear All Business Data (Clean Slate) ---
  async clearAllData(removeDealers = true, password = '') {
    this.assertWritable();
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


