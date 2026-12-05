/**
 * Nandi Traders - GST Tax Invoice & Delivery Challan Generator
 * Generates official, print-ready GST invoices conforming to HSN 2523 standards.
 */

import { store, computeDistributorTagline, isAutoDistributorTagline, isMobileReadOnly, resolveOrderGstRate, escapeHTML } from './state.js';
import { formatCurrency } from './dashboard.js';
import { shareOrderInvoiceWhatsApp } from './whatsapp.js';

let currentInvoiceOrderId = null;

if (typeof window !== 'undefined') {
  window.openInvoiceModal = openInvoiceModal;
  window.downloadCurrentInvoicePDF = downloadCurrentInvoicePDF;
}

export function openInvoiceModal(orderId) {
  currentInvoiceOrderId = orderId;
  const modal = document.getElementById('invoice-modal');
  if (!modal) return;

  const state = store.getState();
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;

  const dealer = state.dealers.find(d => d.id === order.dealerId) || {
    name: order.dealerName,
    city: state.settings?.city || 'Local',
    gstin: 'Unregistered'
  };

  const godown = state.godowns.find(g => g.id === order.godownId) || {
    name: 'Central Yard Depot',
    location: 'Industrial Area'
  };

  const invoiceContainer = document.getElementById('invoice-printable-content');
  if (!invoiceContainer) return;

  const rawTagline = (state.settings && state.settings.tradeTagline) || '';
  const isCustomTagline = rawTagline && !isAutoDistributorTagline(rawTagline);
  const effectiveTagline = isCustomTagline ? rawTagline.trim() : computeDistributorTagline(state.spotPrices || []);

  const baseAmount = parseFloat(order.baseAmount) || 0;
  const freightAmount = parseFloat(order.freightAmount) || 0;
  const taxAmount = parseFloat(order.taxAmount) || 0;
  const ratePerBag = parseFloat(order.ratePerBag) || 0;
  const totalAmount = parseFloat(order.totalAmount) || 0;
  const bags = parseInt(order.quantityBags, 10) || 0;

  const gstPct = resolveOrderGstRate(order, state.settings);

  const sellerGstinMatch = String(state.settings?.gstin || state.settings?.stateCode || '').trim().match(/^(\d{2})/);
  const buyerGstinMatch = String(dealer.gstin || '').trim().match(/^(\d{2})/);
  const isInterState = Boolean(sellerGstinMatch && buyerGstinMatch && sellerGstinMatch[1] !== buyerGstinMatch[1]);

  const cgst = taxAmount / 2;
  const sgst = taxAmount / 2;
  const invYear = order.orderDate && /^\d{4}/.test(order.orderDate) ? order.orderDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);

  invoiceContainer.innerHTML = `
    <div class="invoice-container invoice-printable">
      <!-- Invoice Header -->
      <div class="invoice-header">
        <div style="display: flex; align-items: center; gap: 16px;">
          <img src="assets/cemstex_cover.png" alt="CemSteax Logo" style="width: 58px; height: 58px; border-radius: 8px; border: 1.5px solid #d97706; object-fit: cover; flex-shrink: 0; box-shadow: 0 2px 8px rgba(217,119,6,0.2);">
          <div>
            <div class="invoice-company-name">${escapeHTML(state.settings.companyName)}</div>
            <div style="font-size: 11px; font-weight: 700; color: #d97706; margin-top: 2px;">
              ${escapeHTML(effectiveTagline)}
            </div>
            <div style="font-size: 12px; color: #475569; max-width: 420px; margin-top: 4px; line-height: 1.4;">
              ${escapeHTML(state.settings.address)}<br/>
              <strong>GSTIN:</strong> ${escapeHTML(state.settings.gstin)} | <strong>State Code:</strong> ${escapeHTML(state.settings.stateCode)}<br/>
              <strong>Email:</strong> ${escapeHTML(state.settings.email)} | <strong>Phone:</strong> ${escapeHTML(state.settings.phone)}
            </div>
          </div>
        </div>
        <div style="text-align: right;">
          <div style="display: inline-block; background: #0f172a; color: #ffffff; padding: 4px 14px; font-weight: 800; font-size: 13px; border-radius: 4px; letter-spacing: 0.05em; text-transform: uppercase;">
            TAX INVOICE
          </div>
          <div style="margin-top: 8px; font-size: 13px; font-weight: 700; color: #0f172a;">
            Inv No: <span style="font-family: monospace;">INV-${escapeHTML(invYear)}/${escapeHTML(String(order.id || '').replace('ORD-', ''))}</span>
          </div>
          <div style="font-size: 12px; color: #475569;">Date: <strong>${escapeHTML(order.orderDate)}</strong></div>
          <div style="font-size: 12px; color: #0284c7; font-weight: 700; margin-top: 2px;">
            e-Way Bill: ${escapeHTML(order.eWayBill)}
          </div>
        </div>
      </div>

      <!-- Bill To & Dispatch Details -->
      <div class="invoice-meta-grid">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
          <div style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase;">Billed & Consigned To:</div>
          <div style="font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px;">${escapeHTML(dealer.name)}</div>
          <div style="font-size: 12px; color: #475569; margin-top: 2px;">${escapeHTML(dealer.city || 'Karnataka')}</div>
          <div style="font-size: 12px; color: #0f172a; margin-top: 4px;">
            <strong>Buyer GSTIN:</strong> <span style="font-family: monospace;">${escapeHTML(dealer.gstin)}</span>
          </div>
        </div>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
          <div style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase;">Logistics & Dispatch Details:</div>
          <div style="font-size: 12px; color: #1e293b; margin-top: 4px;"><strong>Dispatch Yard:</strong> ${escapeHTML(godown.name)}</div>
          <div style="font-size: 12px; color: #1e293b;"><strong>Vehicle Registration:</strong> <span style="font-family: monospace; font-weight: 700;">${escapeHTML(order.truckNo || 'Unassigned')}</span></div>
          <div style="font-size: 12px; color: #1e293b;"><strong>Terms of Payment:</strong> ${escapeHTML(order.paymentStatus)}</div>
        </div>
      </div>

      <!-- Itemized Table -->
      <table class="invoice-table">
        <thead>
          <tr>
            <th style="width: 40px;">#</th>
            <th>Description of Goods & Cement Grade</th>
            <th>HSN</th>
            <th>Quantity</th>
            <th>Rate / Bag</th>
            <th style="text-align: right;">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td>
              <strong>${escapeHTML(order.brand)} ${escapeHTML(order.grade)} Cement</strong>
              <div style="font-size: 11px; color: #64748b;">Packed in standard 50kg HDPE / Paper laminated bags</div>
            </td>
            <td style="font-family: monospace;">${escapeHTML(state.settings.hsnCode)}</td>
            <td>
              <strong>${bags.toLocaleString()} Bags</strong>
              <div style="font-size: 11px; color: #64748b;">(${order.quantityMT || (bags / 20)} Metric Tons)</div>
            </td>
            <td style="font-family: monospace;">₹${ratePerBag.toFixed(2)}</td>
            <td style="text-align: right; font-family: monospace; font-weight: 700;">${baseAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td>2</td>
            <td>
              <strong>Dedicated Highway Haulage & Freight</strong>
              <div style="font-size: 11px; color: #64748b;">Trailer transit to destination site</div>
            </td>
            <td style="font-family: monospace;">996511</td>
            <td>1 Job</td>
            <td style="font-family: monospace;">-</td>
            <td style="text-align: right; font-family: monospace; font-weight: 700;">${freightAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        </tbody>
      </table>

      <!-- Totals & Taxes Breakdown -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div style="max-width: 420px; font-size: 11.5px; color: #475569;">
          <div style="font-weight: 700; color: #0f172a; margin-bottom: 4px;">Terms & Conditions:</div>
          <div style="line-height: 1.5; white-space: pre-line; font-size: 11px;">
            ${escapeHTML(state.settings.termsAndConditions)}
          </div>
          <div style="margin-top: 14px; padding: 8px; background: #f1f5f9; border-radius: 4px;">
            <strong>Bank Details for RTGS/NEFT:</strong><br/>
            ${escapeHTML(state.settings.bankName)} • A/C: ${escapeHTML(state.settings.accountNumber)} • IFSC: ${escapeHTML(state.settings.ifscCode)} • ${escapeHTML(state.settings.branchName)}
          </div>
        </div>

        <div class="invoice-totals">
          <div class="invoice-totals-row">
            <span style="color: #64748b;">Taxable Subtotal:</span>
            <span style="font-family: monospace; font-weight: 700;">₹${(baseAmount + freightAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
          </div>
          ${isInterState ? `
            <div class="invoice-totals-row">
              <span style="color: #64748b;">Integrated GST (IGST ${gstPct}%):</span>
              <span style="font-family: monospace;">₹${taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          ` : `
            <div class="invoice-totals-row">
              <span style="color: #64748b;">Central GST (CGST ${(gstPct / 2).toFixed(gstPct % 2 === 0 ? 0 : 1)}%):</span>
              <span style="font-family: monospace;">₹${cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            <div class="invoice-totals-row">
              <span style="color: #64748b;">State GST (SGST ${(gstPct / 2).toFixed(gstPct % 2 === 0 ? 0 : 1)}%):</span>
              <span style="font-family: monospace;">₹${sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          `}
          <div class="invoice-totals-row grand-total">
            <span>Total Payable:</span>
            <span style="font-family: monospace; color: #d97706;">${formatCurrency(totalAmount)}</span>
          </div>
          <div style="font-size: 11px; text-align: right; color: #64748b; margin-top: 2px;">
            (Inclusive of ${gstPct}% GST)
          </div>

          <div style="margin-top: 28px; text-align: right;">
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">For ${escapeHTML(state.settings.companyName)}</div>
            <div style="margin: 20px 0 4px; display: inline-block; border-bottom: 1px solid #0f172a; width: 140px;"></div>
            <div style="font-size: 11px; color: #64748b;">Authorised Signatory</div>
          </div>
        </div>
      </div>
    </div>
  `;

  modal.classList.add('active');
}

export async function downloadCurrentInvoicePDF() {
  const invoiceElement = document.querySelector('.invoice-container.invoice-printable');
  if (!invoiceElement) {
    if (window.showToast) window.showToast('Please open the invoice first.', 'warning');
    return;
  }

  const compName = store.getState()?.settings?.companyName || 'CemSteax';
  const safeCompany = compName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeCompany}_Invoice_${currentInvoiceOrderId || 'GST'}.pdf`;

  // 1. If running inside Electron Desktop App, use pristine native vector PDF generation
  if (window.desktopAPI && typeof window.desktopAPI.savePdf === 'function') {
    if (window.showToast) {
      window.showToast('Generating GST Tax Invoice vector PDF...', 'info');
    }
    try {
      const result = await window.desktopAPI.savePdf({
        defaultFilename: filename,
        landscape: false
      });
      if (result.success) {
        if (window.showToast) {
          window.showToast(`✅ Saved ${filename} successfully!`, 'success');
        }
        return;
      } else if (result.canceled) {
        return; // User canceled save dialog
      }
      console.warn('[PDF] Native export returned error, falling back to engine:', result.error);
    } catch (desktopErr) {
      console.warn('[PDF] Native export exception, falling back to engine:', desktopErr);
    }
  }

  // 2. Browser fallback using isolated DOM sandbox
  if (window.showToast) {
    window.showToast('Preparing GST Tax Invoice PDF download...', 'info');
  }

  if (typeof window.html2pdf === 'function') {
    const origZoom = document.documentElement.style.zoom;
    document.documentElement.style.zoom = '1';
    document.documentElement.classList.add('exporting-pdf');

    const sandbox = document.createElement('div');
    sandbox.id = 'pdf-export-isolated-sandbox';
    sandbox.style.position = 'fixed';
    sandbox.style.left = '0';
    sandbox.style.top = '0';
    sandbox.style.width = '750px';
    sandbox.style.background = '#ffffff';
    sandbox.style.zIndex = '9999999';
    sandbox.style.margin = '0';
    sandbox.style.padding = '0';
    sandbox.style.boxSizing = 'border-box';
    sandbox.style.overflow = 'visible';

    const clonedInvoice = invoiceElement.cloneNode(true);
    clonedInvoice.classList.add('pdf-export-mode');
    clonedInvoice.style.margin = '0';
    clonedInvoice.style.boxShadow = 'none';
    clonedInvoice.style.border = 'none';
    clonedInvoice.style.width = '750px';

    sandbox.appendChild(clonedInvoice);
    document.body.appendChild(sandbox);

    const cleanup = () => {
      if (sandbox && sandbox.parentNode) {
        sandbox.parentNode.removeChild(sandbox);
      }
      document.documentElement.classList.remove('exporting-pdf');
      if (origZoom) {
        document.documentElement.style.zoom = origZoom;
      } else {
        document.documentElement.style.removeProperty('zoom');
      }
    };

    const opt = {
      margin: [7, 7, 7, 7],
      filename: filename,
      image: { type: 'jpeg', quality: 1.0 },
      html2canvas: {
        scale: isMobileReadOnly() ? 2 : 3,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        width: 750,
        windowWidth: 780
      },
      jsPDF: {
        unit: 'mm',
        format: 'a4',
        orientation: 'portrait'
      }
    };

    if (window.AndroidNativeBridge && typeof window.AndroidNativeBridge.savePdf === 'function') {
      window.html2pdf().set(opt).from(clonedInvoice).outputPdf('datauristring')
        .then((dataUri) => {
          cleanup();
          try {
            const res = JSON.parse(window.AndroidNativeBridge.savePdf(dataUri, filename) || '{}');
            if (res.success) {
              if (window.showToast) {
                window.showToast(`✅ Saved PDF to ${res.location || 'Downloads'}`, 'success');
              }
            } else {
              throw new Error(res.error || 'Could not save PDF on device');
            }
          } catch (bridgeErr) {
            console.error('Android PDF Bridge Error:', bridgeErr);
            if (window.showToast) {
              window.showToast(`Failed to save PDF: ${bridgeErr.message}`, 'danger');
            }
          }
        })
        .catch((err) => {
          cleanup();
          console.error('Invoice PDF Generation Error:', err);
          if (window.showToast) {
            window.showToast('Failed to generate PDF on device.', 'danger');
          }
        });
      return;
    }

    window.html2pdf().set(opt).from(clonedInvoice).save()
      .then(() => {
        cleanup();
        if (window.showToast) {
          window.showToast(`✅ Downloaded ${filename} successfully!`, 'success');
        }
      })
      .catch((err) => {
        cleanup();
        console.error('Invoice PDF Generation Error:', err);
        if (isMobileReadOnly()) {
          if (window.showToast) window.showToast('Failed to generate PDF on device.', 'danger');
        } else {
          window.print();
        }
      });
  } else if (!isMobileReadOnly()) {
    window.print();
  } else if (window.showToast) {
    window.showToast('PDF engine unavailable on this device.', 'warning');
  }
}

export function setupInvoiceListeners() {
  const modal = document.getElementById('invoice-modal');
  const closeBtn = document.getElementById('btn-close-invoice-modal');
  const printBtn = document.getElementById('btn-print-invoice');
  const downloadBtn = document.getElementById('btn-download-invoice-pdf');
  const waBtn = document.getElementById('btn-wa-send-invoice');

  if (closeBtn && modal) {
    closeBtn.addEventListener('click', () => modal.classList.remove('active'));
  }

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      window.print();
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener('click', () => {
      downloadCurrentInvoicePDF();
    });
  }

  if (waBtn) {
    waBtn.addEventListener('click', () => {
      if (currentInvoiceOrderId) {
        shareOrderInvoiceWhatsApp(currentInvoiceOrderId);
      }
    });
  }
}
