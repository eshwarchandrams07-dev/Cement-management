/**
 * Nandi Traders - Logistics & Fleet Dispatch Controller
 * Tracks active cement transport trailers, drivers, e-Way bills, and delivery progression.
 */

import { store } from './state.js';
import { getStatusBadgeClass } from './dashboard.js';
import { shareDriverDispatchWhatsApp } from './whatsapp.js';

export function initLogistics() {
  renderFleetView();
  store.subscribe(renderFleetView);
  setupLogisticsListeners();
}

export function renderFleetView() {
  const container = document.getElementById('fleet-grid-container');
  if (!container) return;

  const state = store.getState();
  const fleet = state.fleet;

  container.innerHTML = fleet.map(truck => {
    // Determine stepper states
    const isIdle = truck.status === 'Idle';
    const isLoading = truck.status === 'Loading';
    const isTransit = truck.status === 'In-Transit';
    const isDelivered = truck.status === 'Delivered';

    const step1 = true;
    const step2 = isLoading || isTransit || isDelivered;
    const step3 = isTransit || isDelivered;
    const step4 = isDelivered;

    return `
      <div class="truck-card">
        <div class="truck-card-header">
          <div class="truck-reg">${truck.truckNo}</div>
          <span class="badge ${getStatusBadgeClass(truck.status)}">${truck.status}</span>
        </div>

        <div style="font-size: 13px;">
          <strong style="color: var(--text-primary);">${truck.transporter}</strong>
          <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
            Driver: <strong>${truck.driverName}</strong> (${truck.driverPhone})
          </div>
        </div>

        <!-- Route Stepper -->
        <div class="route-stepper">
          <div class="step-node ${step1 ? 'completed' : ''}" title="Indented">1</div>
          <div class="step-node ${step2 ? (isLoading ? 'active' : 'completed') : ''}" title="Loading at Yard">2</div>
          <div class="step-node ${step3 ? (isTransit ? 'active' : 'completed') : ''}" title="In-Transit">3</div>
          <div class="step-node ${step4 ? 'completed' : ''}" title="Delivered & Unloaded">4</div>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 10.5px; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">
          <span>Indented</span>
          <span>Loading</span>
          <span>In-Transit</span>
          <span>Delivered</span>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 10px; font-size: 12px; display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Current Cargo:</span>
            <strong>${truck.currentOrder ? truck.currentOrder : 'No Active Load'}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Capacity:</span>
            <strong>${truck.capacityMT} MT (${truck.capacityMT * 20} Bags)</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Destination:</span>
            <span style="color: var(--text-primary); max-width: 180px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${truck.destination}
            </span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">e-Way Bill No:</span>
            <span style="font-family: var(--font-mono); font-size: 11px; color: var(--brand-blue);">${truck.eWayBill}</span>
          </div>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap;">
          <button class="btn btn-sm btn-whatsapp share-wa-driver-btn" data-id="${truck.id}" title="Send Dispatch Pass to Driver via WhatsApp">
            💬 WA Pass
          </button>
          ${truck.status === 'Loading' ? `
            <button class="btn btn-sm btn-primary update-fleet-btn" data-id="${truck.id}" data-action="transit" style="flex: 1;">
              🚚 Dispatch Highway
            </button>
          ` : truck.status === 'In-Transit' ? `
            <button class="btn btn-sm btn-primary update-fleet-btn" data-id="${truck.id}" data-action="deliver" style="flex: 1;">
              ✅ Confirm Site POD
            </button>
          ` : truck.status === 'Delivered' ? `
            <button class="btn btn-sm btn-secondary update-fleet-btn" data-id="${truck.id}" data-action="idle" style="flex: 1;">
              🔄 Release to Yard
            </button>
          ` : `
            <button class="btn btn-sm btn-outline-primary" onclick="window.showToast('Select an order in Orders tab to assign trailer', 'info')" style="flex: 1;">
              + Assign Load
            </button>
          `}
        </div>
      </div>
    `;
  }).join('');

  // Attach button events
  container.querySelectorAll('.share-wa-driver-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const truckId = btn.getAttribute('data-id');
      shareDriverDispatchWhatsApp(truckId);
    });
  });

  // Attach button events
  container.querySelectorAll('.update-fleet-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const truckId = btn.getAttribute('data-id');
      const action = btn.getAttribute('data-action');
      const truck = state.fleet.find(f => f.id === truckId);
      if (!truck) return;

      let newStatus, newProgress;

      if (action === 'transit') {
        newStatus = 'In-Transit';
        newProgress = 60;
        truck.status = newStatus;
        truck.progress = newProgress;
        if (truck.currentOrder) {
          store.updateOrderStatus(truck.currentOrder, 'In-Transit');
        }
        window.showToast(`Truck ${truck.truckNo} is now In-Transit on highway.`, 'info');
      } else if (action === 'deliver') {
        newStatus = 'Delivered';
        newProgress = 100;
        truck.status = newStatus;
        truck.progress = newProgress;
        if (truck.currentOrder) {
          store.updateOrderStatus(truck.currentOrder, 'Delivered');
        }
        window.showToast(`Delivery confirmed for ${truck.truckNo}. POD captured!`, 'success');
      } else if (action === 'idle') {
        newStatus = 'Idle';
        newProgress = 0;
        truck.status = newStatus;
        truck.progress = newProgress;
        truck.currentOrder = null;
        truck.destination = 'Standing at Central Yard';
        truck.eWayBill = 'N/A';
        window.showToast(`Truck ${truck.truckNo} returned to Yard (Idle).`, 'info');
      }

      // Persist fleet status to SQLite backend
      if (newStatus !== undefined) {
        store.saveState();
        try {
          await fetch(`/api/fleet/${truckId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: newStatus,
              progress: newProgress,
              currentOrder: truck.currentOrder || null,
              destination: truck.destination,
              eWayBill: truck.eWayBill
            })
          });
        } catch (e) {
          console.warn('Fleet backend sync failed, persisted locally:', e);
        }
      }
    });
  });
}

function setupLogisticsListeners() {
  // Can be extended with vehicle filters or map toggles
}
