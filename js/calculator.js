/**
 * CemTrade 360 - Interactive Cement Quotation & Rate Calculator
 * Calculates landed cost based on brand, grade, tonnage, distance freight, unloading, and GST.
 */

import { store } from './state.js';
import { formatCurrency } from './dashboard.js';
import { shareQuotationWhatsApp } from './whatsapp.js';

let latestQuoteData = null;

export function initCalculator() {
  renderCalculator();
  setupCalculatorListeners();
}

export function renderCalculator() {
  const brandSelect = document.getElementById('calc-brand-select');
  if (!brandSelect) return;

  const state = store.getState();
  brandSelect.innerHTML = state.spotPrices.map(sp => `
    <option value="${sp.brand}|${sp.grade}|${sp.price}">${sp.brand} ${sp.grade}</option>
  `).join('');

  recalculateQuotation();
}

export function recalculateQuotation() {
  const brandSelect = document.getElementById('calc-brand-select');
  if (!brandSelect || !brandSelect.value) return;

  const [brand, grade, baseRateStr] = brandSelect.value.split('|');
  const baseRatePerBag = parseFloat(baseRateStr) || 390;

  const mtInput = document.getElementById('calc-qty-mt');
  const mt = parseFloat(mtInput?.value) || 50;
  const bags = mt * 20;

  const distanceKm = parseFloat(document.getElementById('calc-distance')?.value) || 25;
  const freightPerMtKm = parseFloat(document.getElementById('calc-freight-rate')?.value) || 6.5; // ₹6.5 per MT per km
  const includeUnloading = document.getElementById('calc-include-unloading')?.checked;

  // Base cement cost
  const baseCost = bags * baseRatePerBag;

  // Freight calculation: MT * km * rate
  const totalFreight = Math.round(mt * distanceKm * freightPerMtKm);

  // Unloading: ₹6 per bag if selected
  const unloadingCost = includeUnloading ? bags * 6 : 0;

  // Volume discount
  let discountPct = 0;
  if (mt >= 100) discountPct = 4;
  else if (mt >= 50) discountPct = 2;

  const discountAmount = Math.round((baseCost * discountPct) / 100);
  const taxableTotal = (baseCost - discountAmount) + totalFreight + unloadingCost;
  const gst18 = Math.round(taxableTotal * 0.18);
  const landedTotal = taxableTotal + gst18;
  const effectivePerBag = (landedTotal / bags).toFixed(2);
  const effectivePerMT = (landedTotal / mt).toFixed(2);

  // Store quote data for WhatsApp sharing
  latestQuoteData = {
    brand,
    grade,
    mt,
    bags,
    distance: distanceKm,
    effectivePerBag,
    effectivePerMT,
    baseCost,
    discount: discountAmount,
    freight: totalFreight,
    unloading: unloadingCost,
    taxable: taxableTotal,
    gst: gst18,
    grandTotal: landedTotal
  };

  // Update UI Elements
  const elBagsDisplay = document.getElementById('calc-bags-display');
  if (elBagsDisplay) elBagsDisplay.textContent = bags.toLocaleString();

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setTxt('res-base-cement', formatCurrency(baseCost));
  setTxt('res-discount', discountPct > 0 ? `-${formatCurrency(discountAmount)} (${discountPct}%)` : '₹0');
  setTxt('res-freight', formatCurrency(totalFreight));
  setTxt('res-unloading', formatCurrency(unloadingCost));
  setTxt('res-taxable', formatCurrency(taxableTotal));
  setTxt('res-gst', `${formatCurrency(gst18)} (18% GST)`);
  setTxt('res-grand-total', formatCurrency(landedTotal));
  setTxt('res-per-bag', `₹${effectivePerBag}`);
  setTxt('res-per-mt', `₹${Number(effectivePerMT).toLocaleString('en-IN')}`);
}

function setupCalculatorListeners() {
  const inputs = [
    'calc-brand-select',
    'calc-qty-mt',
    'calc-distance',
    'calc-freight-rate',
    'calc-include-unloading'
  ];

  inputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', recalculateQuotation);
      el.addEventListener('change', recalculateQuotation);
    }
  });

  // WhatsApp Share button
  const waBtn = document.getElementById('btn-share-quote-wa');
  if (waBtn) {
    waBtn.addEventListener('click', () => {
      if (latestQuoteData) {
        shareQuotationWhatsApp(latestQuoteData);
      }
    });
  }

  // Convert to Order button
  const convertBtn = document.getElementById('btn-convert-quote-to-order');
  if (convertBtn) {
    convertBtn.addEventListener('click', () => {
      const mtVal = document.getElementById('calc-qty-mt')?.value || 50;
      
      // Open order modal and prefill
      const orderTab = document.querySelector('[data-tab="orders"]');
      if (orderTab) orderTab.click();

      const openModalBtn = document.getElementById('btn-open-new-order-modal');
      if (openModalBtn) openModalBtn.click();

      setTimeout(() => {
        const orderMt = document.getElementById('order-input-mt');
        const orderBags = document.getElementById('order-input-bags');
        if (orderMt && orderBags) {
          orderMt.value = mtVal;
          orderBags.value = parseFloat(mtVal) * 20;
          orderMt.dispatchEvent(new Event('input'));
        }
        window.showToast(`Quotation transferred to new order drafting form!`, 'info');
      }, 150);
    });
  }
}
