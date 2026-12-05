/**
 * Nandi Traders - WhatsApp 1-Click Communications Hub
 * Formats and dispatches quotation cards, invoice confirmations, and driver haulage instructions.
 */

import { store, resolveOrderGstRate } from './state.js';
import { formatCurrency } from './dashboard.js';

export function initWhatsApp() {
  setupWhatsAppModalListeners();
}

/**
 * Opens WhatsApp preview modal with pre-formatted message
 */
export function openWhatsAppModal({ title, recipientName, defaultPhone, messageText, actionType }) {
  const modal = document.getElementById('whatsapp-share-modal');
  if (!modal) return;

  const titleEl = document.getElementById('wa-modal-title');
  const recipientEl = document.getElementById('wa-recipient-display');
  const phoneInput = document.getElementById('wa-phone-input');
  const messageArea = document.getElementById('wa-message-textarea');

  if (titleEl) titleEl.textContent = title || 'Share via WhatsApp';
  if (recipientEl) recipientEl.textContent = recipientName ? `Recipient: ${recipientName}` : '';
  if (phoneInput) {
    // Format phone: strip spaces and leading +
    const cleanPhone = (defaultPhone || '').replace(/[^\d]/g, '');
    phoneInput.value = cleanPhone;
  }
  if (messageArea) messageArea.value = messageText || '';

  modal.classList.add('active');
}

/**
 * 1. Generates shareable WhatsApp text for Commercial Quotation
 */
export function shareQuotationWhatsApp(quoteData) {
  const state = store.getState();
  const s = state.settings;

  const gstPct = quoteData.gstRate !== undefined && quoteData.gstRate !== null ? Number(quoteData.gstRate) : 18;
  const halfGstStr = (gstPct / 2).toFixed(gstPct % 2 === 0 ? 0 : 1);

  const msg = 
`🏗️ *CEMENT COMMERCIAL QUOTATION*
*Supplier:* ${s.companyName}
${s.tradeTagline ? `_${s.tradeTagline}_\n` : ''}
📦 *Product:* ${quoteData.brand} ${quoteData.grade} Cement
⚖️ *Quantity:* ${quoteData.mt} Metric Tons (${quoteData.bags.toLocaleString()} Bags of 50kg)
📍 *Delivery Distance:* ~${quoteData.distance} km from Depot

*Rate Breakdown:*
• Landed Rate / Bag: *₹${quoteData.effectivePerBag}* (Incl ${gstPct}% GST)
• Landed Rate / MT: *₹${Number(quoteData.effectivePerMT).toLocaleString('en-IN')}*
• Base Value: ${formatCurrency(quoteData.baseCost)}
${quoteData.discount > 0 ? `• Tier Discount: -${formatCurrency(quoteData.discount)}\n` : ''}• Freight & Transit: ${formatCurrency(quoteData.freight)}
${quoteData.unloading > 0 ? `• Unloading & Stacking: ${formatCurrency(quoteData.unloading)}\n` : ''}• GST (CGST ${halfGstStr}% + SGST ${halfGstStr}%): ${formatCurrency(quoteData.gst)}

💰 *TOTAL PAYABLE:* *${formatCurrency(quoteData.grandTotal)}*

⏳ _Quotation valid for 24 hours subject to plant price revision._
📞 *Contact:* ${s.phone} | ${s.email}
🏛️ *GSTIN:* ${s.gstin}`;

  openWhatsAppModal({
    title: `💬 Share ${quoteData.brand} Quotation via WhatsApp`,
    recipientName: 'Customer / Builder',
    defaultPhone: '91',
    messageText: msg,
    actionType: 'quote'
  });
}

/**
 * 2. Generates shareable WhatsApp text for Order & GST Invoice Confirmation
 */
export function shareOrderInvoiceWhatsApp(orderId) {
  const state = store.getState();
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;

  const dealer = state.dealers.find(d => d.id === order.dealerId) || {
    name: order.dealerName,
    phone: ''
  };
  const s = state.settings;
  const invYear = order.orderDate && /^\d{4}/.test(order.orderDate) ? order.orderDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
  const gstPct = resolveOrderGstRate(order, s);

  const msg =
`📄 *CEMENT DISPATCH & TAX INVOICE*
*From:* ${s.companyName}
----------------------------------------
📋 *Invoice / Indent No:* INV-${invYear}/${order.id.replace('ORD-', '')}
📅 *Date:* ${order.orderDate}
🏢 *Consignee:* ${order.dealerName}

📦 *Cement Grade:* ${order.brand} ${order.grade}
⚖️ *Quantity:* ${order.quantityMT} MT (${(order.quantityBags || 0).toLocaleString()} Bags)
🚚 *Vehicle Reg:* ${order.truckNo || 'Unassigned'}
🛣️ *e-Way Bill No:* ${order.eWayBill}
📍 *Dispatch Location:* ${s.companyName} Shop

💵 *Invoice Amount:* *${formatCurrency(order.totalAmount)}* (Incl ${gstPct}% GST)
💳 *Payment Terms:* ${order.paymentStatus}
📌 *Status:* ${order.status.toUpperCase()}

🏦 *Bank Transfer Details:*
Bank: ${s.bankName}
A/C: ${s.accountNumber}
IFSC: ${s.ifscCode}
Branch: ${s.branchName}

📞 Helpdesk: ${s.phone}`;

  openWhatsAppModal({
    title: `💬 Send Invoice ${order.id} to ${dealer.name}`,
    recipientName: dealer.name,
    defaultPhone: dealer.phone || '91',
    messageText: msg,
    actionType: 'invoice'
  });
}

/**
 * 3. Generates driver haulage dispatch sheet on WhatsApp
 */
export function shareDriverDispatchWhatsApp(truckId) {
  const state = store.getState();
  const truck = state.fleet.find(f => f.id === truckId);
  if (!truck) return;

  const s = state.settings;
  const order = state.orders.find(o => o.id === truck.currentOrder);

  const msg =
`🚚 *CEMENT TRUCK LOADING & DISPATCH PASS*
*Fleet Operator:* ${s.companyName}
----------------------------------------
🚛 *Truck Reg:* *${truck.truckNo}*
👤 *Driver:* ${truck.driverName} (${truck.driverPhone})
🏢 *Transporter:* ${truck.transporter}
⚖️ *Load Capacity:* ${truck.capacityMT} MT

📋 *Indent Cargo Ref:* ${truck.currentOrder || 'Direct Dispatch'}
📦 *Material:* ${order ? `${order.brand} ${order.grade} (${order.quantityBags} Bags)` : 'Full Trailer Load'}
🏭 *Loading Origin:* ${truck.origin}
🎯 *Destination Site:* *${truck.destination}*
📑 *e-Way Bill No:* *${truck.eWayBill}*

⚠️ *Driver Instructions:*
1. Verify tarpaulin covering against rain & moisture.
2. Ensure e-Way bill printout / digital QR is kept in cabin.
3. Obtain authorized customer signature & seal on Delivery Challan (POD).
4. Report un-loading completion immediately.

Depot Incharge Contact: ${s.phone}`;

  openWhatsAppModal({
    title: `💬 Dispatch Instructions for Truck ${truck.truckNo}`,
    recipientName: `${truck.driverName} (${truck.transporter})`,
    defaultPhone: truck.driverPhone || '91',
    messageText: msg,
    actionType: 'driver'
  });
}

/**
 * 4. Generates shareable WhatsApp text for Dealer Outstanding Dues Reminder
 */
export function shareDealerDuesWhatsApp(dealerId) {
  const state = store.getState();
  const dealer = state.dealers.find(d => d.id === dealerId);
  if (!dealer) return;

  const s = state.settings;
  const msg =
`🔔 *OUTSTANDING BALANCE REMINDER*
*From:* ${s.companyName}
----------------------------------------
Dear ${dealer.contactPerson || dealer.name},

Greetings from ${s.companyName}.
This is a gentle reminder regarding your current ledger outstanding balance:

💼 *Account:* ${dealer.name}
💰 *Total Outstanding Balance:* *${formatCurrency(dealer.outstandingBalance)}*
⏳ *Agreed Credit Terms:* ${dealer.creditDays || 30} Days Net

Kindly arrange the payment via RTGS/NEFT/UPI to ensure uninterrupted supply and dispatch of cement orders.

🏦 *Bank Transfer Details:*
Bank: ${s.bankName}
A/C: ${s.accountNumber}
IFSC: ${s.ifscCode}
Branch: ${s.branchName}

If you have already processed the payment, please reply with the UTR / Cheque reference number.
Thank you for your business!
📞 ${s.phone}`;

  openWhatsAppModal({
    title: `💬 Payment Reminder for ${dealer.name}`,
    recipientName: dealer.name,
    defaultPhone: dealer.phone || '91',
    messageText: msg,
    actionType: 'reminder'
  });
}

// Make it globally accessible for inline onclick triggers
if (typeof window !== 'undefined') {
  window.shareDealerDuesWhatsApp = shareDealerDuesWhatsApp;
}

function setupWhatsAppModalListeners() {
  const modal = document.getElementById('whatsapp-share-modal');
  const closeBtn = document.getElementById('btn-close-wa-modal');
  const cancelBtn = document.getElementById('btn-cancel-wa-modal');
  const sendBtn = document.getElementById('btn-send-wa-action');
  const copyBtn = document.getElementById('btn-copy-wa-message');

  const closeFn = () => modal && modal.classList.remove('active');
  if (closeBtn) closeBtn.addEventListener('click', closeFn);
  if (cancelBtn) cancelBtn.addEventListener('click', closeFn);

  // Copy text action
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const text = document.getElementById('wa-message-textarea')?.value || '';
      navigator.clipboard.writeText(text).then(() => {
        window.showToast('Message copied to clipboard!', 'success');
      }).catch(() => {
        window.showToast('Could not copy automatically. Please select & copy.', 'warning');
      });
    });
  }

  // Open WhatsApp Web or App
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      const phoneInput = document.getElementById('wa-phone-input');
      const textInput = document.getElementById('wa-message-textarea');

      let phone = (phoneInput?.value || '').replace(/[^\d]/g, '');
      // Strip trunk leading 0 on 11-digit Indian mobile numbers (e.g. 09876543210 -> 9876543210)
      if (phone.length === 11 && phone.startsWith('0')) {
        phone = phone.slice(1);
      }
      // If 10-digit Indian number without country code, prepend 91
      if (phone.length === 10) {
        phone = '91' + phone;
      }

      const text = encodeURIComponent(textInput?.value || '');
      const url = phone 
        ? `https://api.whatsapp.com/send?phone=${phone}&text=${text}`
        : `https://api.whatsapp.com/send?text=${text}`;

      if (window.AndroidNativeBridge && typeof window.AndroidNativeBridge.openExternalUrl === 'function') {
        const opened = window.AndroidNativeBridge.openExternalUrl(url);
        if (!opened) {
          window.open(url, '_blank');
        }
      } else {
        window.open(url, '_blank');
      }
      closeFn();
      window.showToast('WhatsApp launched with message!', 'success');
    });
  }
}
