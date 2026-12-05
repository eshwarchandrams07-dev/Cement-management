/**
 * Nandi Traders - Logistics & Fleet Dispatch Controller
 * Tracks active cement transport trailers, drivers, e-Way bills, and delivery progression.
 */

import { store, escapeHTML } from './state.js';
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
    const isAvailable = truck.status === 'Available' || truck.status === 'Idle';
    const isLoading = truck.status === 'Loading';
    const isDispatched = truck.status === 'Dispatched';

    const step1 = true;
    const step2 = isLoading || isDispatched;
    const step3 = isDispatched;

    const safeId = escapeHTML(truck.id);
    return `
      <div class="truck-card">
        <div class="truck-card-header">
          <div class="truck-reg">${escapeHTML(truck.truckNo)}</div>
          <span class="badge ${getStatusBadgeClass(truck.status)}">${escapeHTML(truck.status)}</span>
        </div>

        <div style="font-size: 13px;">
          <strong style="color: var(--text-primary);">${escapeHTML(truck.transporter)}</strong>
          <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
            Driver: <strong>${escapeHTML(truck.driverName)}</strong> (${escapeHTML(truck.driverPhone)})
          </div>
        </div>

        <!-- Route Stepper -->
        <div class="route-stepper">
          <div class="step-node ${step1 ? 'completed' : ''}" title="Indented">1</div>
          <div class="step-node ${step2 ? (isLoading ? 'active' : 'completed') : ''}" title="Loading at Yard">2</div>
          <div class="step-node ${step3 ? 'completed' : ''}" title="Dispatched">3</div>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 10.5px; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">
          <span>Indented</span>
          <span>Loading</span>
          <span>Dispatched</span>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 10px; font-size: 12px; display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Current Cargo:</span>
            <strong>${truck.currentOrder ? escapeHTML(truck.currentOrder) : 'No Active Load'}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Capacity:</span>
            <strong>${truck.capacityMT} MT (${truck.capacityMT * 20} Bags)</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">Destination:</span>
            <span style="color: var(--text-primary); max-width: 180px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${escapeHTML(truck.destination)}
            </span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-muted);">e-Way Bill No:</span>
            <span style="font-family: var(--font-mono); font-size: 11px; color: var(--brand-blue);">${escapeHTML(truck.eWayBill)}</span>
          </div>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap;">
          <button class="btn btn-sm btn-whatsapp share-wa-driver-btn" data-id="${safeId}" title="Send Dispatch Pass to Driver via WhatsApp">
            💬 WA Pass
          </button>
          ${truck.status === 'Loading' ? `
            <button class="btn btn-sm btn-primary update-fleet-btn" data-id="${safeId}" data-action="dispatch" style="flex: 1;">
              🚚 Mark Dispatched
            </button>
          ` : (truck.status === 'Dispatched' || truck.status === 'In-Transit' || truck.status === 'Delivered') ? `
            <button class="btn btn-sm btn-secondary update-fleet-btn" data-id="${safeId}" data-action="release" style="flex: 1;">
              🔄 Release to Yard
            </button>
          ` : `
            <button type="button" class="btn btn-sm btn-outline-primary btn-assign-load-hint" style="flex: 1;">
              + Assign Load
            </button>
          `}
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.btn-assign-load-hint').forEach(btn => {
    btn.addEventListener('click', () => {
      window.showToast('Select an order in Orders tab to assign trailer', 'info');
    });
  });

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

      const prevTruckSnapshot = { ...truck };
      if (action === 'dispatch' || action === 'transit') {
        newStatus = 'Dispatched';
        newProgress = 100;
        truck.status = newStatus;
        truck.progress = newProgress;
        if (truck.currentOrder) {
          await store.updateOrderStatus(truck.currentOrder, 'Confirmed').catch(() => {});
        }
      } else if (action === 'release' || action === 'idle' || action === 'deliver') {
        newStatus = 'Available';
        newProgress = 0;
        truck.status = newStatus;
        truck.progress = newProgress;
        truck.currentOrder = null;
        truck.destination = 'Standing at Central Yard';
        truck.eWayBill = 'N/A';
      }

      // Persist fleet status to SQLite backend
      if (newStatus !== undefined) {
        try {
          const res = await fetch(`/api/fleet/${encodeURIComponent(truckId)}/status`, {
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
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok) {
            if (res.status === 404 && !ct.includes('application/json')) {
              store.saveState();
            } else {
              const errBody = await res.json().catch(() => ({}));
              throw new Error(errBody.message || errBody.error || 'Failed to update truck status');
            }
          } else {
            const body = await res.json().catch(() => ({}));
            if (body.state) {
              store.data = body.state;
            }
            store.saveState();
          }
          window.showToast(
            newStatus === 'Dispatched'
              ? `Truck ${truck.truckNo} dispatched.`
              : `Truck ${truck.truckNo} returned to Yard (Available).`,
            'info'
          );
        } catch (e) {
          Object.assign(truck, prevTruckSnapshot);
          store.saveState();
          window.showToast(e.message || 'Failed to update truck status', 'danger');
        }
      }
    });
  });
}

function setupLogisticsListeners() {
  // Can be extended with vehicle filters or map toggles
}
