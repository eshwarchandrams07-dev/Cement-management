/**
 * CemSteax ERP — Enterprise Marketing & Interactive Simulator Controller
 * Clean, minimal, high-performance interactions for cement distribution operations.
 */

document.addEventListener('DOMContentLoaded', () => {

  // ========================================================================
  // 1. Scroll Progress Bar & Sticky Header
  // ========================================================================
  const scrollProgressBar = document.getElementById('scroll-progress-bar');
  const siteHeader = document.getElementById('site-header');

  window.addEventListener('scroll', () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    const scrollPercent = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;

    if (scrollProgressBar) {
      scrollProgressBar.style.width = `${scrollPercent}%`;
    }

    if (siteHeader) {
      if (scrollTop > 25) {
        siteHeader.classList.add('scrolled');
      } else {
        siteHeader.classList.remove('scrolled');
      }
    }
  });

  // Theme Toggle (Light / Dark Mode)
  const themeToggleBtn = document.getElementById('btn-theme-toggle');
  const themeIcon = document.getElementById('theme-toggle-icon');
  
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('cemsteax_website_theme', theme);
    if (themeIcon) {
      themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    }
    if (themeToggleBtn) {
      themeToggleBtn.title = `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`;
    }
  }

  const savedTheme = localStorage.getItem('cemsteax_website_theme') || 
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }

  // Mobile Menu Toggle
  const mobileBtn = document.getElementById('btn-mobile-menu');
  const navMenu = document.getElementById('nav-menu');
  if (mobileBtn && navMenu) {
    mobileBtn.addEventListener('click', () => {
      const isOpen = navMenu.style.display === 'flex';
      navMenu.style.display = isOpen ? 'none' : 'flex';
      navMenu.style.flexDirection = 'column';
      navMenu.style.position = 'absolute';
      navMenu.style.top = '70px';
      navMenu.style.left = '0';
      navMenu.style.right = '0';
      navMenu.style.background = '#ffffff';
      navMenu.style.padding = '20px';
      navMenu.style.borderBottom = '1px solid var(--border-hairline)';
      navMenu.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.1)';
      navMenu.style.gap = '14px';
    });

    navMenu.querySelectorAll('.nav-item').forEach(link => {
      link.addEventListener('click', () => {
        if (window.innerWidth <= 960) {
          navMenu.style.display = 'none';
        }
      });
    });
  }

  // ========================================================================
  // 2. Section Tracking Pill (Minimal Status Badge)
  // ========================================================================
  const quickNavLabel = document.getElementById('quick-nav-label');
  const trackedSections = document.querySelectorAll('section[id]');
  const desktopNavLinks = document.querySelectorAll('.desktop-nav .nav-item, .desktop-nav .nav-link');

  const sectionTitles = {
    'hero': 'CemSteax Brand',
    'cockpit-overview': 'Operational Cockpit',
    'workflow': 'Operational Workflow',
    'comparison': 'Cement ERP vs Generic',
    'features': 'Full Feature Suite',
    'simulator': 'Hands-on Simulator',
    'roi-calculator': 'Dealership ROI',
    'pricing': 'Commercial Plans',
    'downloads': 'Desktop Package',
    'contact': 'Schedule Demo'
  };

  const sectionObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const id = entry.target.id;
        if (quickNavLabel && sectionTitles[id]) {
          quickNavLabel.textContent = sectionTitles[id];
        }

        desktopNavLinks.forEach(link => {
          link.classList.remove('active');
          if (link.getAttribute('href') === `#${id}`) {
            link.classList.add('active');
          }
        });
      }
    });
  }, { threshold: 0.25, rootMargin: '-10% 0px -40% 0px' });

  trackedSections.forEach(section => sectionObserver.observe(section));

  // ========================================================================
  // 3. Numeric Trust Counters
  // ========================================================================
  const metricValues = document.querySelectorAll('.metric-val, .trust-num');
  let metricsAnimated = false;

  const counterObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting && !metricsAnimated) {
        metricsAnimated = true;
        animateMetrics();
      }
    });
  }, { threshold: 0.2 });

  if (metricValues.length > 0) {
    counterObserver.observe(metricValues[0]);
  }

  function animateMetrics() {
    metricValues.forEach(el => {
      const target = parseFloat(el.getAttribute('data-target'));
      const format = el.getAttribute('data-format');
      let current = 0;
      const steps = 50;
      const increment = target / steps;
      let count = 0;

      const timer = setInterval(() => {
        count++;
        current += increment;
        if (count >= steps) {
          current = target;
          clearInterval(timer);
        }

        if (format === 'bags') {
          el.textContent = `${Math.round(current).toLocaleString('en-IN')}+`;
        } else if (format === 'percent') {
          el.textContent = `${current.toFixed(1)}%`;
        } else if (format === 'seconds') {
          el.textContent = `${Math.round(current)}s`;
        } else {
          el.textContent = Math.round(current).toString();
        }
      }, 25);
    });
  }

  // ========================================================================
  // 3b. Hero Cockpit Live Operations Board Switcher
  // ========================================================================
  const heroPanelBtns = document.querySelectorAll('.eq-btn');
  const heroPanels = document.querySelectorAll('.erp-view-panel');

  heroPanelBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-heropanel');
      heroPanelBtns.forEach(b => b.classList.remove('active'));
      heroPanels.forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) {
        targetPanel.classList.add('active');
      }
    });
  });

  // ========================================================================
  // 4. Scrollytelling Workflow ("From Siding to Site")
  // ========================================================================
  const narrativeCards = document.querySelectorAll('.narrative-card, .scrolly-step');
  const cockpitViews = document.querySelectorAll('.cockpit-view, .cockpit-stage');
  const stageNavBtns = document.querySelectorAll('.stage-nav-btn, .scrolly-jump-btn');
  const cockpitStageBadge = document.getElementById('cockpit-stage-badge');

  const stageTitles = {
    'stage-1': 'Stage 1/6 • Rake & Godown Sync',
    'stage-2': 'Stage 2/6 • Landed Rate Freight',
    'stage-3': 'Stage 3/6 • 10s GST Tax Invoice',
    'stage-4': 'Stage 4/6 • Fleet & Logistics',
    'stage-5': 'Stage 5/6 • Credit Guard & Aging',
    'stage-6': 'Stage 6/6 • Universal AI Copilot'
  };

  function switchWorkflowStage(stageId) {
    cockpitViews.forEach(view => view.classList.remove('active'));
    stageNavBtns.forEach(btn => {
      btn.classList.remove('active');
      btn.setAttribute('aria-selected', 'false');
    });

    const activeView = document.getElementById(stageId);
    if (activeView) {
      activeView.classList.add('active');
    }

    const matchingBtn = document.querySelector(`.stage-nav-btn[data-stage="${stageId}"], .scrolly-jump-btn[data-stage="${stageId}"]`);
    if (matchingBtn) {
      matchingBtn.classList.add('active');
      matchingBtn.setAttribute('aria-selected', 'true');
    }

    if (cockpitStageBadge && stageTitles[stageId]) {
      cockpitStageBadge.textContent = stageTitles[stageId];
    }

    triggerMicroAnimation(stageId);
  }

  const scrollyObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        narrativeCards.forEach(card => card.classList.remove('active'));
        entry.target.classList.add('active');

        const stageId = entry.target.getAttribute('data-stage');
        if (stageId) {
          switchWorkflowStage(stageId);
        }
      }
    });
  }, { root: null, rootMargin: '-20% 0px -40% 0px', threshold: 0.2 });

  narrativeCards.forEach(card => scrollyObserver.observe(card));

  stageNavBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const stageId = btn.getAttribute('data-stage');
      const targetCard = document.querySelector(`.narrative-card[data-stage="${stageId}"], .scrolly-step[data-stage="${stageId}"]`);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      switchWorkflowStage(stageId);
    });
  });

  function triggerMicroAnimation(stageId) {
    if (stageId === 'stage-1') {
      const bar = document.getElementById('scrolly-rake-bar');
      if (bar) {
        bar.style.width = '35%';
        setTimeout(() => { bar.style.width = '78%'; }, 180);
      }
    } else if (stageId === 'stage-2') {
      const price = document.getElementById('scrolly-animated-price');
      if (price) {
        price.textContent = 'Calculating...';
        setTimeout(() => { price.textContent = '₹408.62 / bag'; }, 250);
      }
    } else if (stageId === 'stage-6') {
      const aiQuery = document.getElementById('scrolly-ai-query');
      if (aiQuery && !aiQuery.dataset.typed) {
        typeText(aiQuery, "Who owes money past 30 days credit terms?", 30);
        aiQuery.dataset.typed = 'true';
      }
    }
  }

  function typeText(element, text, speed) {
    element.textContent = '';
    let i = 0;
    const timer = setInterval(() => {
      if (i < text.length) {
        element.textContent += text.charAt(i);
        i++;
      } else {
        clearInterval(timer);
      }
    }, speed);
  }

  // Interactive AI prompt chips in Scrolly Stage 6
  const aiChips = document.querySelectorAll('.ai-chip-btn, .ai-prompt-chip');
  const aiQueryBox = document.getElementById('scrolly-ai-query');
  const aiResponseBox = document.getElementById('scrolly-ai-response');

  const scrollyAiResponses = {
    'dues': `<div class="sql-code-tag">SELECT name, balance, overdue_days FROM dealers WHERE overdue_days > 30;</div>
             <p><strong>Found 1 High-Risk Default Account:</strong></p>
             <p>• <strong>Apex Infrastructure & Projects:</strong> Outstanding <strong>₹6,80,000</strong> (exceeds ₹6.00L credit limit by ₹80,000, 38 days overdue).</p>
             <div class="ai-tip">💡 Action: Automated WhatsApp payment statement queued. Billing is automatically locked on this account.</div>`,

    'stock': `<div class="sql-code-tag">SELECT brand, current_bags, capacity_bags FROM inventory WHERE godown_id = 'GDN-001';</div>
              <p><strong>Main Godown Cement Stock (4,050 Bags / 202.5 MT):</strong></p>
              <p>• ACC Concrete+ OPC 53: <strong>1,400 Bags (70 MT)</strong><br/>
              • Ramco Supercrete PPC: <strong>1,250 Bags (62.5 MT)</strong><br/>
              • Priya Super OPC 53: <strong>800 Bags (40 MT)</strong><br/>
              • Zuari Cement OPC 53: <strong>600 Bags (30 MT)</strong></p>
              <div class="ai-tip">✅ Yard capacity at 67.5% — ready for railhead rake arriving tomorrow.</div>`,

    'sales': `<div class="sql-code-tag">SELECT brand, SUM(quantity_bags), SUM(total_amount) FROM orders WHERE order_date = CURRENT_DATE GROUP BY brand;</div>
              <p><strong>Today's Live Dispatch Volume (2,450 Bags / 122.5 MT):</strong></p>
              <p>1. <strong>ACC Cement:</strong> 1,029 Bags (₹4,05,426)<br/>
              2. <strong>Ramco Cement:</strong> 685 Bags (₹2,52,080)<br/>
              3. <strong>Priya Cement:</strong> 440 Bags (₹1,66,320)<br/>
              4. <strong>Zuari Cement:</strong> 294 Bags (₹1,12,308)</p>
              <div class="ai-tip">💰 Total turnover: <strong>₹9,36,134</strong> across 4 dispatch lorries.</div>`
  };

  aiChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const queryType = chip.getAttribute('data-query');
      if (aiQueryBox) {
        aiQueryBox.textContent = chip.textContent;
      }
      if (aiResponseBox && scrollyAiResponses[queryType]) {
        aiResponseBox.innerHTML = '<span style="color: var(--primary);">Querying local encrypted SQLite database...</span>';
        setTimeout(() => {
          aiResponseBox.innerHTML = scrollyAiResponses[queryType];
        }, 300);
      }
    });
  });

  // ========================================================================
  // 5. Interactive Simulator Section Tabs
  // ========================================================================
  const simTabs = document.querySelectorAll('.sim-tab, .sim-tab-btn');
  const simPanes = document.querySelectorAll('.sim-pane, .sim-panel');

  simTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetId = tab.getAttribute('data-target');
      simTabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      simPanes.forEach(p => p.classList.remove('active'));

      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      const targetPane = document.getElementById(targetId);
      if (targetPane) {
        targetPane.classList.add('active');
      }
    });
  });

  // ------------------------------------------------------------------------
  // Simulator Tab 1: Billing & Dual MT/Bags Converter
  // ------------------------------------------------------------------------
  const invBagsInput = document.getElementById('sim-inv-bags');
  const invMtInput = document.getElementById('sim-inv-mt');
  const invBrandSelect = document.getElementById('sim-inv-brand');
  const invDealerSelect = document.getElementById('sim-inv-dealer');
  const invTruckInput = document.getElementById('sim-inv-truck');
  const invUnloadingCheck = document.getElementById('sim-inv-unloading');

  const prevCustomer = document.getElementById('prev-customer');
  const prevBrand = document.getElementById('prev-brand');
  const prevQty = document.getElementById('prev-qty');
  const prevRate = document.getElementById('prev-rate');
  const prevSubtotal = document.getElementById('prev-subtotal');
  const prevGst = document.getElementById('prev-gst');
  const prevTotal = document.getElementById('prev-total');
  const prevTruck = document.getElementById('prev-truck');

  const brandBasePrices = {
    'ACC Concrete+ OPC 53': 388,
    'ACC Suraksha PPC': 362,
    'Ramco Super Grade OPC 53': 392,
    'Ramco Supercrete PPC': 368,
    'Priya Super OPC 53': 378,
    'Priya Champion PPC': 352,
    'Zuari Cement OPC 53': 382
  };

  function updateBillingPreview() {
    if (!invBagsInput || !invBrandSelect) return;

    const bags = parseInt(invBagsInput.value, 10) || 0;
    const mt = (bags / 20).toFixed(2);
    const selectedBrand = invBrandSelect.value;
    const baseRate = brandBasePrices[selectedBrand] || 388;
    const hasUnload = invUnloadingCheck ? invUnloadingCheck.checked : true;
    const unloadRate = hasUnload ? 6 : 0;
    const unitRate = baseRate + unloadRate;

    const totalInvoice = bags * unitRate;
    // 28% GST split
    const taxableValue = totalInvoice / 1.28;
    const totalGst = totalInvoice - taxableValue;

    if (prevCustomer && invDealerSelect) {
      prevCustomer.textContent = invDealerSelect.value.split('(')[0].trim();
    }
    if (prevBrand) {
      prevBrand.textContent = selectedBrand;
    }
    if (prevQty) {
      prevQty.textContent = `${bags.toLocaleString('en-IN')} Bags (${mt} MT)`;
    }
    if (prevRate) {
      prevRate.textContent = `₹${unitRate.toFixed(2)}`;
    }
    if (prevSubtotal) {
      prevSubtotal.textContent = `₹${Math.round(taxableValue).toLocaleString('en-IN')}`;
    }
    if (prevGst) {
      prevGst.textContent = `₹${Math.round(totalGst).toLocaleString('en-IN')} (CGST 14% + SGST 14%)`;
    }
    if (prevTotal) {
      prevTotal.textContent = `₹${Math.round(totalInvoice).toLocaleString('en-IN')}`;
    }
    if (prevTruck && invTruckInput) {
      prevTruck.textContent = invTruckInput.value || 'KA-01-AB-4450';
    }
  }

  if (invBagsInput && invMtInput) {
    invBagsInput.addEventListener('input', () => {
      const bags = parseFloat(invBagsInput.value) || 0;
      invMtInput.value = (bags / 20).toFixed(2);
      updateBillingPreview();
    });

    invMtInput.addEventListener('input', () => {
      const mt = parseFloat(invMtInput.value) || 0;
      invBagsInput.value = Math.round(mt * 20);
      updateBillingPreview();
    });
  }

  if (invBrandSelect) invBrandSelect.addEventListener('change', updateBillingPreview);
  if (invDealerSelect) invDealerSelect.addEventListener('change', updateBillingPreview);
  if (invTruckInput) invTruckInput.addEventListener('input', updateBillingPreview);
  if (invUnloadingCheck) invUnloadingCheck.addEventListener('change', updateBillingPreview);

  // Lorry Presets
  const presetBtns = document.querySelectorAll('.btn-preset');
  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      presetBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const val = parseInt(btn.getAttribute('data-preset'), 10);
      if (invBagsInput && invMtInput) {
        invBagsInput.value = val;
        invMtInput.value = (val / 20).toFixed(2);
        updateBillingPreview();
      }
    });
  });

  updateBillingPreview();

  // Full GST Tax Invoice Modal Generator
  const btnGenInv = document.getElementById('btn-generate-sim-invoice');
  const invoiceModal = document.getElementById('invoice-modal');

  if (btnGenInv && invoiceModal) {
    btnGenInv.addEventListener('click', () => {
      populateTaxInvoiceModal();
      invoiceModal.classList.add('active');
    });
  }

  function populateTaxInvoiceModal() {
    const bags = parseInt(invBagsInput.value, 10) || 500;
    const mt = (bags / 20).toFixed(2);
    const brand = invBrandSelect.value;
    const baseRate = brandBasePrices[brand] || 388;
    const unitRate = baseRate + (invUnloadingCheck && invUnloadingCheck.checked ? 6 : 0);
    const totalAmount = bags * unitRate;
    const taxable = totalAmount / 1.28;
    const totalGst = totalAmount - taxable;
    const halfGst = totalGst / 2;

    const dealerEl = document.getElementById('tax-modal-dealer');
    const truckEl = document.getElementById('tax-modal-truck');
    const brandEl = document.getElementById('tax-modal-brand');
    const bagsEl = document.getElementById('tax-modal-bags');
    const rateEl = document.getElementById('tax-modal-rate');
    const taxableEl = document.getElementById('tax-modal-taxable');
    const calcTaxableEl = document.getElementById('tax-modal-calc-taxable');
    const cgstEl = document.getElementById('tax-modal-cgst');
    const sgstEl = document.getElementById('tax-modal-sgst');
    const totalEl = document.getElementById('tax-modal-total');

    if (dealerEl) dealerEl.textContent = invDealerSelect.value.split('(')[0].trim();
    if (truckEl) truckEl.textContent = invTruckInput.value || 'KA-01-AB-4450';
    if (brandEl) brandEl.textContent = brand;
    if (bagsEl) bagsEl.textContent = `${bags.toLocaleString('en-IN')} Bags (${mt} MT)`;
    if (rateEl) rateEl.textContent = `₹${unitRate.toFixed(2)}`;
    if (taxableEl) taxableEl.textContent = `₹${taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (calcTaxableEl) calcTaxableEl.textContent = `₹${taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (cgstEl) cgstEl.textContent = `₹${halfGst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (sgstEl) sgstEl.textContent = `₹${halfGst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (totalEl) totalEl.textContent = `₹${totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // ------------------------------------------------------------------------
  // Simulator Tab 2: Landed Rate Calculator
  // ------------------------------------------------------------------------
  const calcBrand = document.getElementById('calc-brand');
  const calcBags = document.getElementById('calc-bags');
  const calcMt = document.getElementById('calc-mt');
  const calcDist = document.getElementById('calc-dist');
  const calcFreight = document.getElementById('calc-freight');
  const calcUnloading = document.getElementById('calc-unloading');

  const outPerBag = document.getElementById('calc-out-per-bag');
  const outPerMt = document.getElementById('calc-out-per-mt');
  const outFreight = document.getElementById('calc-out-freight-total');
  const outGst = document.getElementById('calc-out-gst-total');
  const outGrand = document.getElementById('calc-out-grand-total');

  function updateLandedCalculator() {
    if (!calcBrand || !calcBags) return;

    const brand = calcBrand.value;
    const baseRate = brandBasePrices[brand] || 388;
    const bags = parseInt(calcBags.value, 10) || 1000;
    const mt = bags / 20;
    const dist = parseFloat(calcDist.value) || 0;
    const freightRate = parseFloat(calcFreight.value) || 0;
    const hasUnload = calcUnloading ? calcUnloading.checked : true;
    const unloadCostPerBag = hasUnload ? 6 : 0;

    const totalFreight = mt * dist * freightRate;
    const totalUnload = bags * unloadCostPerBag;

    const exDepotTaxable = (baseRate / 1.28) * bags;
    const totalTaxable = exDepotTaxable + totalFreight + totalUnload;
    const gst28 = totalTaxable * 0.28;
    const grandTotal = totalTaxable + gst28;

    const finalPerBag = bags > 0 ? grandTotal / bags : 0;
    const finalPerMt = mt > 0 ? grandTotal / mt : 0;

    if (outPerBag) outPerBag.textContent = `₹${finalPerBag.toFixed(2)}`;
    if (outPerMt) outPerMt.textContent = `₹${Math.round(finalPerMt).toLocaleString('en-IN')}`;
    if (outFreight) outFreight.textContent = `₹${Math.round(totalFreight).toLocaleString('en-IN')}`;
    if (outGst) outGst.textContent = `₹${Math.round(gst28).toLocaleString('en-IN')}`;
    if (outGrand) outGrand.textContent = `₹${Math.round(grandTotal).toLocaleString('en-IN')}`;
  }

  if (calcBags && calcMt) {
    calcBags.addEventListener('input', () => {
      calcMt.value = (parseInt(calcBags.value, 10) / 20).toFixed(1);
      updateLandedCalculator();
    });
    calcMt.addEventListener('input', () => {
      calcBags.value = Math.round(parseFloat(calcMt.value) * 20);
      updateLandedCalculator();
    });
  }

  if (calcBrand) calcBrand.addEventListener('change', updateLandedCalculator);
  if (calcDist) calcDist.addEventListener('input', updateLandedCalculator);
  if (calcFreight) calcFreight.addEventListener('input', updateLandedCalculator);
  if (calcUnloading) calcUnloading.addEventListener('change', updateLandedCalculator);

  // Distance Presets
  const distPresetBtns = document.querySelectorAll('.btn-dist-preset');
  distPresetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      distPresetBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const dist = parseFloat(btn.getAttribute('data-dist'));
      if (calcDist) {
        calcDist.value = dist;
        updateLandedCalculator();
      }
    });
  });

  updateLandedCalculator();

  // ------------------------------------------------------------------------
  // Simulator Tab 3: Rake Intake Simulation
  // ------------------------------------------------------------------------
  const btnInwardRake = document.getElementById('btn-sim-inward-rake');
  const mainGodownStock = document.getElementById('main-godown-stock-val');
  const mainGodownBar = document.getElementById('main-godown-bar');

  if (btnInwardRake) {
    btnInwardRake.addEventListener('click', () => {
      btnInwardRake.disabled = true;
      btnInwardRake.innerHTML = '<span>⏳ Unloading Rake Wagon (1,200 Bags)...</span>';

      setTimeout(() => {
        let current = parseInt(mainGodownStock.dataset.stock, 10) || 2800;
        current += 1200;
        mainGodownStock.dataset.stock = current;
        mainGodownStock.textContent = `${current.toLocaleString('en-IN')} Bags (${(current / 20).toFixed(1)} MT)`;
        if (mainGodownBar) {
          const pct = Math.min(100, Math.round((current / 6000) * 100));
          mainGodownBar.style.width = `${pct}%`;
        }
        btnInwardRake.disabled = false;
        btnInwardRake.innerHTML = '<span>✅ Rake Inward Logged (+60 MT)</span>';
        showToast('📦 Inward Rake Delivery of 1,200 Bags (60.0 MT) logged to Main Godown.');

        setTimeout(() => {
          btnInwardRake.innerHTML = '<span>🚂 Simulate Incoming Rake Delivery (+1,200 Bags)</span>';
        }, 3000);
      }, 600);
    });
  }

  // ------------------------------------------------------------------------
  // Simulator Tab 4: WhatsApp Reminder Modal
  // ------------------------------------------------------------------------
  const whatsappBtns = document.querySelectorAll('.btn-sim-whatsapp');
  const whatsappModal = document.getElementById('whatsapp-modal');
  const whatsappMsgText = document.getElementById('whatsapp-msg-text');
  const btnOpenWaChat = document.getElementById('btn-open-wa-chat');

  whatsappBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const currentBtn = e.target.closest('.btn-sim-whatsapp') || btn;
      const row = currentBtn.closest('tr');
      const dealer = currentBtn.dataset.dealer || (row && row.dataset.dealer) || 'Valued Customer';
      const balance = currentBtn.dataset.balance || (row && row.dataset.balance) || '₹3,50,000';
      const days = currentBtn.dataset.days || (row && row.dataset.days) || '24';

      const msg = `Dear ${dealer},\n\nThis is a polite reminder from *CemSteax* regarding your outstanding cement supply balance of *${balance}* (overdue by ${days} days).\n\nKindly clear this payment or share the UTR reference receipt at your earliest convenience to maintain continuous lorry dispatch priority.\n\n*Bank Transfer Details:*\nBank: HDFC Bank Ltd\nA/C: 50200084920199\nIFSC: HDFC0000240\n\nThank you for your valued business!\n— CemSteax Accounts Desk`;

      if (whatsappMsgText) {
        whatsappMsgText.textContent = msg;
      }
      if (whatsappModal) {
        whatsappModal.classList.add('active');
      }
    });
  });

  if (btnOpenWaChat) {
    btnOpenWaChat.addEventListener('click', () => {
      showToast('Opening WhatsApp Web with formatted payment statement...');
      if (whatsappModal) whatsappModal.classList.remove('active');
    });
  }

  // ------------------------------------------------------------------------
  // Simulator Tab 5: AI Terminal Queries
  // ------------------------------------------------------------------------
  const simPromptBtns = document.querySelectorAll('.sim-prompt-btn');
  const simAiTerminal = document.getElementById('sim-ai-terminal');

  const terminalResponses = {
    'dues': [
      '> Executing SQLite query: SELECT name, credit_limit, balance, overdue_days FROM dealers WHERE overdue_days > 30;',
      '---------------------------------------------------------------------------',
      '⚠️  OVERDUE AGING AUDIT (> 30 DAYS):',
      '• Apex Infrastructure & Projects: Outstanding ₹6,80,000 (38 days overdue)',
      '  Credit Limit: ₹6,00,000 | Breach: +₹80,000 | Status: HARD BILLING LOCK ENGAGED',
      '💡 Action: Automated WhatsApp payment statement queued. Next truck loading halted.'
    ],
    'stock': [
      '> Executing SQLite query: SELECT godown_name, brand, grade, bags, mt FROM inventory_view;',
      '---------------------------------------------------------------------------',
      '📦  CURRENT MULTI-GODOWN INVENTORY (6,850 Bags / 342.5 MT):',
      '• GDN-001 (Main Yard):       4,050 Bags (202.5 MT) - ACC 53, Ramco, Priya, Zuari',
      '• GDN-002 (Railhead Siding): 2,800 Bags (140.0 MT) - Factory direct wagons',
      '✅ Physical stock is healthy. Buffer alerts active at 500 bags threshold.'
    ],
    'sales': [
      '> Executing SQLite query: SELECT brand, SUM(quantity_bags), SUM(total_amount) FROM orders WHERE order_date = CURRENT_DATE GROUP BY brand;',
      '---------------------------------------------------------------------------',
      '📊  TODAY\'S DISPATCH TURNOVER: ₹9,36,134.00 (2,450 Bags / 122.5 MT)',
      '1. ACC Cement:   1,029 Bags (₹4,05,426) | Avg Rate: ₹394.00',
      '2. Ramco Cement: 685 Bags   (₹2,52,080) | Avg Rate: ₹368.00',
      '3. Priya Cement: 440 Bags   (₹1,66,320) | Avg Rate: ₹378.00',
      '4. Zuari Cement: 294 Bags   (₹1,12,308) | Avg Rate: ₹382.00',
      '🚚 4 lorries cleared gate with valid GST e-invoices.'
    ],
    'forecast': [
      '> Executing SQLite predictive model: AVG(daily_run_rate) over 14 days vs current_stock;',
      '---------------------------------------------------------------------------',
      '🔮  STOCK DEPLETION FORECAST FOR ACC CONCRETE+ OPC 53:',
      '• Current Yard Stock: 1,400 Bags (70.0 MT)',
      '• Average Daily Outward: 215 Bags/day',
      '• Depletion Runway: 6.5 Days remaining',
      '💡 Recommendation: Indent 1 railway wagon rake (1,200 bags) from plant before Friday.'
    ]
  };

  simPromptBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.getAttribute('data-query');
      if (simAiTerminal && terminalResponses[q]) {
        simAiTerminal.innerHTML = `<div class="terminal-row"><span class="t-prompt">></span> Querying SQLite...</div>`;
        let delay = 0;
        terminalResponses[q].forEach(line => {
          delay += 100;
          setTimeout(() => {
            const row = document.createElement('div');
            row.className = 'terminal-row';
            row.textContent = line;
            simAiTerminal.appendChild(row);
            simAiTerminal.scrollTop = simAiTerminal.scrollHeight;
          }, delay);
        });
      }
    });
  });

  // ========================================================================
  // 6. Dealership ROI Calculator
  // ========================================================================
  const sliderVolume = document.getElementById('slider-volume');
  const sliderCredit = document.getElementById('slider-credit-days');
  const sliderStaff = document.getElementById('slider-staff');

  const valVolume = document.getElementById('val-volume');
  const valCredit = document.getElementById('val-credit-days');
  const valStaff = document.getElementById('val-staff');

  const outRoiSavings = document.getElementById('out-roi-savings');
  const outHoursSaved = document.getElementById('out-hours-saved');
  const outLeakage = document.getElementById('out-leakage-prevented');

  function calculateDealershipRoi() {
    if (!sliderVolume || !sliderCredit || !sliderStaff) return;

    const bags = parseInt(sliderVolume.value, 10);
    const creditDays = parseInt(sliderCredit.value, 10);
    const staff = parseInt(sliderStaff.value, 10);

    valVolume.textContent = `${bags.toLocaleString('en-IN')} Bags/mo`;
    valCredit.textContent = `${creditDays} Days`;
    valStaff.textContent = `${staff} Operator${staff > 1 ? 's' : ''}`;

    const billsCount = bags / 150;
    const hoursSaved = Math.round((billsCount * 5.5) / 60) + (staff * 14);

    const monthlyTurnover = bags * 380;
    const badDebtPrevented = Math.round(monthlyTurnover * 0.007);
    const interestSaved = Math.round((monthlyTurnover * (creditDays / 365) * 0.12) * 0.25);
    const laborSaved = hoursSaved * 350;

    const totalBenefit = badDebtPrevented + interestSaved + laborSaved;

    if (outRoiSavings) {
      outRoiSavings.textContent = `₹${Math.round(totalBenefit).toLocaleString('en-IN')}`;
    }
    if (outHoursSaved) {
      outHoursSaved.textContent = `${hoursSaved} hrs/mo`;
    }
    if (outLeakage) {
      outLeakage.textContent = `₹${Math.round(badDebtPrevented).toLocaleString('en-IN')}`;
    }
  }

  if (sliderVolume && sliderCredit && sliderStaff) {
    sliderVolume.addEventListener('input', calculateDealershipRoi);
    sliderCredit.addEventListener('input', calculateDealershipRoi);
    sliderStaff.addEventListener('input', calculateDealershipRoi);
    calculateDealershipRoi();
  }

  // ========================================================================
  // 7. Commercial Plans Pricing Toggle
  // ========================================================================
  const pricingToggle = document.getElementById('pricing-period-toggle');
  const lblMonthly = document.getElementById('toggle-lbl-monthly');
  const lblAnnual = document.getElementById('toggle-lbl-annual');

  const priceNormal = document.getElementById('price-normal');
  const periodNormal = document.getElementById('period-normal');
  const pricePro = document.getElementById('price-pro');
  const periodPro = document.getElementById('period-pro');

  if (pricingToggle) {
    pricingToggle.addEventListener('change', () => {
      const isAnnual = pricingToggle.checked;
      if (lblAnnual && lblMonthly) {
        lblAnnual.classList.toggle('active', isAnnual);
        lblMonthly.classList.toggle('active', !isAnnual);
      }

      if (isAnnual) {
        if (priceNormal) priceNormal.textContent = '₹14,999';
        if (periodNormal) periodNormal.textContent = 'per year / machine';
        if (pricePro) pricePro.textContent = '₹24,999';
        if (periodPro) periodPro.textContent = 'per year / machine';
      } else {
        if (priceNormal) priceNormal.textContent = '₹1,499';
        if (periodNormal) periodNormal.textContent = 'per month / machine';
        if (pricePro) pricePro.textContent = '₹2,499';
        if (periodPro) periodPro.textContent = 'per month / machine';
      }
    });

    if (lblMonthly) {
      lblMonthly.addEventListener('click', () => {
        pricingToggle.checked = false;
        pricingToggle.dispatchEvent(new Event('change'));
      });
    }
    if (lblAnnual) {
      lblAnnual.addEventListener('click', () => {
        pricingToggle.checked = true;
        pricingToggle.dispatchEvent(new Event('change'));
      });
    }
  }

  // ========================================================================
  // 8. Desktop Download Modal & App Cover Presentation
  // ========================================================================
  const dlTriggers = document.querySelectorAll('.btn-download-trigger');
  const dlModal = document.getElementById('download-info-modal');
  const dlTitle = document.getElementById('dl-modal-os-title');
  const dlPlatformTag = document.getElementById('dl-modal-platform-tag');
  const dlDownloadBtn = document.getElementById('dl-modal-download-btn');
  const dlFilenameEl = document.getElementById('dl-modal-filename');
  const dlFilesizeEl = document.getElementById('dl-modal-filesize');

  dlTriggers.forEach(btn => {
    btn.addEventListener('click', () => {
      const os = btn.getAttribute('data-os') || 'Windows';
      if (dlTitle) {
        dlTitle.textContent = `CEMSTEX Desktop Package for ${os}`;
      }

      if (os === 'Windows') {
        if (dlPlatformTag) dlPlatformTag.textContent = 'Windows 10 / 11 (x64)';
        if (dlFilenameEl) dlFilenameEl.textContent = 'CemSteax_Setup_v2.0.0.exe';
        if (dlFilesizeEl) dlFilesizeEl.textContent = '84.2 MB • Official NSIS Installer';
        if (dlDownloadBtn) {
          dlDownloadBtn.href = 'downloads/CemSteax_Setup_v2.0.0.exe';
          dlDownloadBtn.setAttribute('download', 'CemSteax_Setup_v2.0.0.exe');
        }
      } else if (os === 'macOS') {
        if (dlPlatformTag) dlPlatformTag.textContent = 'macOS Apple Silicon & Intel';
        if (dlFilenameEl) dlFilenameEl.textContent = 'CemSteax_v2.0.0_arm64.dmg';
        if (dlFilesizeEl) dlFilesizeEl.textContent = '107.0 MB • Universal DMG';
        if (dlDownloadBtn) {
          dlDownloadBtn.href = 'downloads/CemSteax_v2.0.0_arm64.dmg';
          dlDownloadBtn.setAttribute('download', 'CemSteax_v2.0.0_arm64.dmg');
        }
      } else {
        if (dlPlatformTag) dlPlatformTag.textContent = 'Linux AppImage / Debian';
        if (dlFilenameEl) dlFilenameEl.textContent = 'CemSteax_v2.0.0.AppImage';
        if (dlFilesizeEl) dlFilesizeEl.textContent = '88.5 MB • Self-Contained AppImage';
        if (dlDownloadBtn) {
          dlDownloadBtn.href = 'downloads/CemSteax_v2.0.0.AppImage';
          dlDownloadBtn.setAttribute('download', 'CemSteax_v2.0.0.AppImage');
        }
      }

      if (dlModal) {
        dlModal.classList.add('active');
      }
    });
  });

  // ========================================================================
  // 9. Lead Generation Form Handler
  // ========================================================================
  const leadForm = document.getElementById('demo-lead-form');
  const bookedModal = document.getElementById('demo-booked-modal');

  if (leadForm) {
    leadForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const firm = document.getElementById('lead-firm-name').value;
      const phone = document.getElementById('lead-phone').value;
      const city = document.getElementById('lead-city').value;
      const volume = document.getElementById('lead-volume').value;

      showToast(`Thank you ${firm}. Our architect will reach out to ${phone} within 2 hours.`);
      leadForm.reset();

      if (bookedModal) {
        const bFirm = document.getElementById('booked-firm-name');
        const bPhone = document.getElementById('booked-phone');
        const bCity = document.getElementById('booked-city');
        const bVol = document.getElementById('booked-volume');

        if (bFirm) bFirm.textContent = firm;
        if (bPhone) bPhone.textContent = phone;
        if (bCity) bCity.textContent = city;
        if (bVol) bVol.textContent = volume;

        bookedModal.classList.add('active');
      }
    });
  }

  // ========================================================================
  // 10. Generic Modal Close Handlers
  // ========================================================================
  const modalCloseBtns = document.querySelectorAll('.modal-close, .btn-close-modal, .modal-close-btn');
  const allModals = document.querySelectorAll('.modal-backdrop, .modal-overlay');

  modalCloseBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      allModals.forEach(m => m.classList.remove('active'));
    });
  });

  allModals.forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('active');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      allModals.forEach(m => m.classList.remove('active'));
    }
  });

  // Toast Helper
  function showToast(message) {
    const toast = document.getElementById('site-toast');
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add('show');

    setTimeout(() => {
      toast.classList.remove('show');
    }, 4500);
  }

  // Live Clock in Cockpit Header
  const liveClockEl = document.getElementById('cockpit-live-clock');
  if (liveClockEl) {
    function updateClock() {
      const now = new Date();
      liveClockEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    updateClock();
    setInterval(updateClock, 30000);
  }
});
