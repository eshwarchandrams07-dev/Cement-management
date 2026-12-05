/**
 * Nandi Traders - Interactive Cement Quotation & Rate Calculator
 * Calculates landed cost based on brand, grade, tonnage, distance freight, unloading, and GST.
 */

import { store, escapeHTML } from './state.js';
import { formatCurrency } from './dashboard.js';
import { shareQuotationWhatsApp } from './whatsapp.js';

let latestQuoteData = null;

export function initCalculator() {
  renderCalculator();
  setupCalculatorListeners();
  store.subscribe(renderCalculator);
}

export function renderCalculator() {
  const brandSelect = document.getElementById('calc-brand-select');
  if (!brandSelect) return;

  const currentVal = brandSelect.value;
  const state = store.getState();
  if (state.spotPrices && state.spotPrices.length > 0) {
    brandSelect.innerHTML = state.spotPrices.map(sp => `
      <option value="${escapeHTML(sp.brand)}|${escapeHTML(sp.grade)}|${sp.price}">${escapeHTML(sp.brand)} ${escapeHTML(sp.grade)} (₹${sp.price}/bag)</option>
    `).join('');
    if (currentVal && Array.from(brandSelect.options).some(o => o.value === currentVal)) {
      brandSelect.value = currentVal;
    }
  }

  recalculateQuotation();
}

export function recalculateQuotation() {
  const brandSelect = document.getElementById('calc-brand-select');
  if (!brandSelect || !brandSelect.value) return;

  const [brand, grade, baseRateStr] = brandSelect.value.split('|');
  const baseRatePerBag = parseFloat(baseRateStr) || 390;

  const mtInput = document.getElementById('calc-qty-mt');
  const bagsInput = document.getElementById('calc-qty-bags');

  let mt = parseFloat(mtInput?.value);
  let bags = parseFloat(bagsInput?.value);

  if (isNaN(mt) && isNaN(bags)) {
    mt = 0;
    bags = 0;
  } else if (isNaN(bags)) {
    mt = Math.max(0, mt);
    bags = Math.round(mt * 20);
  } else if (isNaN(mt)) {
    bags = Math.max(0, bags);
    mt = parseFloat((bags / 20).toFixed(3));
  } else {
    bags = Math.max(0, bags);
    mt = Math.max(0, mt);
  }

  const distanceKm = Math.max(0, parseFloat(document.getElementById('calc-distance')?.value) || 0);
  const freightPerMtKm = Math.max(0, parseFloat(document.getElementById('calc-freight-rate')?.value) || 0);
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
  const netBaseCost = baseCost - discountAmount;
  const taxableTotal = netBaseCost + totalFreight + unloadingCost;
  const settings = store.getState().settings || {};
  const parsedGst = Number(settings.gstRate);
  const gstPct = (settings.gstRate !== undefined && settings.gstRate !== null && settings.gstRate !== '' && !isNaN(parsedGst)) ? Math.max(0, parsedGst) : 18;
  const gstAmount = Math.round(taxableTotal * (gstPct / 100));
  const landedTotal = taxableTotal + gstAmount;
  const effectivePerBag = bags > 0 ? (landedTotal / bags).toFixed(2) : '0.00';
  const effectivePerMT = mt > 0 ? (landedTotal / mt).toFixed(2) : '0.00';
  const discountedBasePerBag = bags > 0 ? (netBaseCost / bags) : baseRatePerBag;

  // Store quote data for WhatsApp sharing & Order conversion
  latestQuoteData = {
    brand,
    grade,
    mt,
    bags,
    distance: distanceKm,
    baseRatePerBag,
    discountedBasePerBag,
    effectivePerBag,
    effectivePerMT,
    baseCost,
    discount: discountAmount,
    freight: totalFreight,
    unloading: unloadingCost,
    taxable: taxableTotal,
    gstRate: gstPct,
    gst: gstAmount,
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
  setTxt('res-gst', `${formatCurrency(gstAmount)} (${gstPct}% GST)`);
  setTxt('res-grand-total', formatCurrency(landedTotal));
  setTxt('res-per-bag', `₹${effectivePerBag}`);
  setTxt('res-per-mt', `₹${Number(effectivePerMT).toLocaleString('en-IN')}`);
}

function setupCalculatorListeners() {
  const mtInput = document.getElementById('calc-qty-mt');
  const bagsInput = document.getElementById('calc-qty-bags');

  function syncFromBags() {
    if (!bagsInput) return;
    if (bagsInput.value === '') {
      if (mtInput) mtInput.value = '';
    } else {
      const rawBags = parseFloat(bagsInput.value);
      if (!isNaN(rawBags)) {
        const clampedBags = Math.max(0, Math.round(rawBags));
        if (rawBags < 0) bagsInput.value = String(clampedBags);
        if (mtInput) mtInput.value = parseFloat((clampedBags / 20).toFixed(3));
      }
    }
    recalculateQuotation();
  }

  function syncFromMt() {
    if (!mtInput) return;
    if (mtInput.value === '') {
      if (bagsInput) bagsInput.value = '';
    } else {
      const rawMt = parseFloat(mtInput.value);
      if (!isNaN(rawMt)) {
        const clampedMt = Math.max(0, rawMt);
        if (rawMt < 0) mtInput.value = String(clampedMt);
        if (bagsInput) bagsInput.value = Math.round(clampedMt * 20);
      }
    }
    recalculateQuotation();
  }

  if (bagsInput) {
    bagsInput.addEventListener('input', syncFromBags);
    bagsInput.addEventListener('change', syncFromBags);
  }

  if (mtInput) {
    mtInput.addEventListener('input', syncFromMt);
    mtInput.addEventListener('change', syncFromMt);
  }

  const otherInputs = [
    'calc-brand-select',
    'calc-distance',
    'calc-freight-rate',
    'calc-include-unloading'
  ];

  otherInputs.forEach(id => {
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
      const bagsVal = document.getElementById('calc-qty-bags')?.value || (parseFloat(mtVal) * 20);
      
      // Open order modal and prefill
      const orderTab = document.querySelector('[data-tab="orders"]');
      if (orderTab) orderTab.click();

      const openModalBtn = document.getElementById('btn-open-new-order-modal');
      if (openModalBtn) openModalBtn.click();

      setTimeout(() => {
        const orderMt = document.getElementById('order-input-mt');
        const orderBags = document.getElementById('order-input-bags');
        const orderBrand = document.getElementById('order-select-brand');
        const orderFreight = document.getElementById('order-input-freight');
        const orderRate = document.getElementById('order-input-rate');

        if (orderMt && orderBags) {
          orderMt.value = mtVal;
          orderBags.value = bagsVal;
        }

        if (latestQuoteData) {
          if (orderBrand && latestQuoteData.brand && latestQuoteData.grade) {
            const target = `${latestQuoteData.brand} ${latestQuoteData.grade}`.toLowerCase();
            let matchedIdx = -1;
            for (let i = 0; i < orderBrand.options.length; i++) {
              if (orderBrand.options[i].value.toLowerCase() === target) {
                matchedIdx = i;
                break;
              }
            }
            if (matchedIdx === -1) {
              for (let i = 0; i < orderBrand.options.length; i++) {
                if (orderBrand.options[i].text.toLowerCase().includes(target) ||
                    orderBrand.options[i].value.toLowerCase().includes(latestQuoteData.brand.toLowerCase())) {
                  matchedIdx = i;
                  break;
                }
              }
            }
            if (matchedIdx >= 0) {
              orderBrand.selectedIndex = matchedIdx;
              orderBrand.dispatchEvent(new Event('change'));
            }
          }
          if (orderFreight) {
            orderFreight.value = (latestQuoteData.freight || 0) + (latestQuoteData.unloading || 0);
          }
          if (orderRate && latestQuoteData.discountedBasePerBag !== undefined) {
            // Transfer pre-tax cement rate per bag (avoiding double-counting GST & freight)
            orderRate.value = Number(latestQuoteData.discountedBasePerBag.toFixed(2));
          }
        }

        if (orderMt) orderMt.dispatchEvent(new Event('input'));
        window.showToast(`Quotation transferred to new order drafting form!`, 'info');
      }, 150);
    });
  }
}
