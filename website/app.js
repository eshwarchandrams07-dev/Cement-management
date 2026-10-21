/**
 * CemTrade 360 - Interactive Showcase & Scrollytelling Engine
 * Advanced scroll-driven transitions, live calculators, and software simulation
 */

document.addEventListener('DOMContentLoaded', () => {

  // ========================================================================
  // 1. Global Scroll Progress Bar & Adaptive Header
  // ========================================================================
  const scrollProgressBar = document.getElementById('scroll-progress-bar');
  const siteHeader = document.querySelector('.site-header');

  window.addEventListener('scroll', () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    const scrollPercent = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;

    if (scrollProgressBar) {
      scrollProgressBar.style.width = `${scrollPercent}%`;
    }

    if (siteHeader) {
      if (scrollTop > 40) {
        siteHeader.classList.add('scrolled');
      } else {
        siteHeader.classList.remove('scrolled');
      }
    }
  });

  // Mobile Menu Toggle
  const mobileBtn = document.getElementById('btn-mobile-menu');
  const navLinks = document.getElementById('nav-links');
  if (mobileBtn && navLinks) {
    mobileBtn.addEventListener('click', () => {
      navLinks.classList.toggle('mobile-open');
    });
  }

  // ========================================================================
  // 2. Scroll-Driven Scrollytelling Engine ("How the Software Works")
  // ========================================================================
  const scrollySteps = document.querySelectorAll('.scrolly-step');
  const cockpitStages = document.querySelectorAll('.cockpit-stage');
  const jumpButtons = document.querySelectorAll('.scrolly-jump-btn');
  const cockpitBadge = document.getElementById('cockpit-stage-badge');

  const stageTitles = {
    'stage-1': 'Stage 1/6 • Rake & Godown Sync',
    'stage-2': 'Stage 2/6 • Landed Rate Freight',
    'stage-3': 'Stage 3/6 • 10s GST Tax Invoice',
    'stage-4': 'Stage 4/6 • Credit Guard & Lock',
    'stage-5': 'Stage 5/6 • Sales Register & PDF',
    'stage-6': 'Stage 6/6 • AI Business Copilot'
  };

  function switchCockpitStage(stageId) {
    cockpitStages.forEach(st => st.classList.remove('active'));
    jumpButtons.forEach(btn => btn.classList.remove('active'));

    const activeStage = document.getElementById(stageId);
    if (activeStage) {
      activeStage.classList.add('active');
    }

    const matchingJumpBtn = document.querySelector(`.scrolly-jump-btn[data-stage="${stageId}"]`);
    if (matchingJumpBtn) {
      matchingJumpBtn.classList.add('active');
    }

    if (cockpitBadge && stageTitles[stageId]) {
      cockpitBadge.textContent = stageTitles[stageId];
    }

    // Trigger stage-specific animations
    triggerStageAnimation(stageId);
  }

  // Use IntersectionObserver to track which narrative step is in view
  const stepObserverOptions = {
    root: null,
    rootMargin: '-20% 0px -40% 0px',
    threshold: 0.2
  };

  const stepObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        scrollySteps.forEach(step => step.classList.remove('active'));
        entry.target.classList.add('active');

        const stageId = entry.target.getAttribute('data-stage');
        if (stageId) {
          switchCockpitStage(stageId);
        }
      }
    });
  }, stepObserverOptions);

  scrollySteps.forEach(step => stepObserver.observe(step));

  // Quick Jump buttons click handler
  jumpButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const stageId = btn.getAttribute('data-stage');
      const targetStep = document.querySelector(`.scrolly-step[data-stage="${stageId}"]`);
      if (targetStep) {
        targetStep.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      switchCockpitStage(stageId);
    });
  });

  // Stage micro-animations
  function triggerStageAnimation(stageId) {
    if (stageId === 'stage-1') {
      const bar = document.getElementById('scrolly-rake-bar');
      if (bar) {
        bar.style.width = '20%';
        setTimeout(() => { bar.style.width = '78%'; }, 200);
      }
    } else if (stageId === 'stage-2') {
      const animatedPrice = document.getElementById('scrolly-animated-price');
      if (animatedPrice) {
        animatedPrice.textContent = 'Calculating...';
        setTimeout(() => { animatedPrice.textContent = '₹408.62 / bag'; }, 300);
      }
    } else if (stageId === 'stage-6') {
      // Simulate typing prompt in AI copilot if not already typed
      const aiInput = document.getElementById('scrolly-ai-query');
      if (aiInput && !aiInput.dataset.typed) {
        typeText(aiInput, "Who owes money past 30 days credit terms?", 40);
        aiInput.dataset.typed = 'true';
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

  // ========================================================================
  // 3. AI Copilot Interactive Chips (In Stage 6)
  // ========================================================================
  const aiChips = document.querySelectorAll('.ai-prompt-chip');
  const aiAnswerBox = document.getElementById('scrolly-ai-response');
  const aiQueryBox = document.getElementById('scrolly-ai-query');

  const aiMockResponses = {
    'dues': `🔍 **SQLite Query Executed:**\n\`SELECT name, balance, overdue_days FROM dealers WHERE overdue_days > 30;\`\n\n⚠️ **Found 1 High-Risk Default Account:**\n• **Apex Infrastructure & Projects:** Outstanding **₹6,80,000** (exceeds ₹6.00L credit limit by ₹80,000, 38 days overdue).\n\n💡 **System Action:** Automatic billing lock engaged. Suggested action: Send 1-tap WhatsApp payment notice before approving next dispatch.`,
    'stock': `🔍 **SQLite Query Executed:**\n\`SELECT brand, grade, current_bags, capacity_bags FROM inventory WHERE godown_id = 'GDN-001';\`\n\n📦 **Main Godown Current Cement Stock (4,050 Bags / 202.5 MT):**\n• ACC Concrete+ OPC 53: **1,400 Bags (70 MT)**\n• Ramco Supercrete PPC: **1,250 Bags (62.5 MT)**\n• Priya Super OPC 53: **800 Bags (40 MT)**\n• Zuari Cement OPC 53: **600 Bags (30 MT)**\n\n✅ Yard capacity at 67.5% — safe for upcoming railhead rake intake.`,
    'sales': `🔍 **SQLite Query Executed:**\n\`SELECT brand, SUM(quantity_bags), SUM(total_amount) FROM orders WHERE order_date = CURRENT_DATE GROUP BY brand;\`\n\n📊 **Today's Live Dispatch Volume (2,450 Bags / 122.5 MT):**\n1. **ACC Cement:** 1,029 Bags (₹4,05,426) - 42% volume\n2. **Ramco Cement:** 685 Bags (₹2,52,080) - 28% volume\n3. **Priya Cement:** 440 Bags (₹1,66,320) - 18% volume\n4. **Zuari Cement:** 294 Bags (₹1,12,308) - 12% volume\n\n💰 Total turnover: **₹9,36,134** across 4 dispatch lorries.`
  };

  aiChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const queryType = chip.getAttribute('data-query');
      if (aiQueryBox) {
        aiQueryBox.textContent = chip.textContent;
      }
      if (aiAnswerBox) {
        aiAnswerBox.innerHTML = '<span style="color: var(--c-peach);">⚡ Querying local encrypted SQLite database...</span>';
        setTimeout(() => {
          if (aiMockResponses[queryType]) {
            aiAnswerBox.innerHTML = aiMockResponses[queryType].replace(/\n/g, '<br/>');
          }
        }, 400);
      }
    });
  });

  // ========================================================================
  // 4. Interactive Full Simulator Tabs Section
  // ========================================================================
  const simTabs = document.querySelectorAll('.sim-tab-btn');
  const simPanels = document.querySelectorAll('.sim-panel');

  simTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetId = tab.getAttribute('data-target');
      simTabs.forEach(t => t.classList.remove('active'));
      simPanels.forEach(p => p.classList.remove('active'));

      tab.classList.add('active');
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) {
        targetPanel.classList.add('active');
      }
    });
  });

  // Quick Invoicing Calculator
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

  const brandPrices = {
    'ACC Concrete+ OPC 53': 388,
    'ACC Suraksha PPC': 362,
    'Ramco Super Grade OPC 53': 392,
    'Ramco Supercrete PPC': 368,
    'Priya Super OPC 53': 378,
    'Priya Champion PPC': 352,
    'Zuari Cement OPC 53': 382
  };

  function updateInvoicePreview() {
    if (!invBagsInput || !invBrandSelect) return;

    const bags = parseInt(invBagsInput.value, 10) || 0;
    const mt = (bags / 20).toFixed(2);
    const selectedBrand = invBrandSelect.value;
    const baseRatePerBag = brandPrices[selectedBrand] || 388;
    const includeUnloading = invUnloadingCheck ? invUnloadingCheck.checked : true;
    const unloadingPerBag = includeUnloading ? 6 : 0;
    const effectiveRate = baseRatePerBag + unloadingPerBag;

    const subtotal = bags * effectiveRate;
    const baseBeforeTax = subtotal / 1.18;
    const gstAmount = subtotal - baseBeforeTax;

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
      prevRate.textContent = `₹${effectiveRate.toFixed(2)}`;
    }
    if (prevSubtotal) {
      prevSubtotal.textContent = `₹${Math.round(baseBeforeTax).toLocaleString('en-IN')}`;
    }
    if (prevGst) {
      prevGst.textContent = `₹${Math.round(gstAmount).toLocaleString('en-IN')} (CGST 9% + SGST 9%)`;
    }
    if (prevTotal) {
      prevTotal.textContent = `₹${Math.round(subtotal).toLocaleString('en-IN')}`;
    }
    if (prevTruck && invTruckInput) {
      prevTruck.textContent = invTruckInput.value || 'KA-01-AB-4450';
    }
  }

  if (invBagsInput && invMtInput) {
    invBagsInput.addEventListener('input', () => {
      const bags = parseFloat(invBagsInput.value) || 0;
      invMtInput.value = (bags / 20).toFixed(2);
      updateInvoicePreview();
    });

    invMtInput.addEventListener('input', () => {
      const mt = parseFloat(invMtInput.value) || 0;
      invBagsInput.value = Math.round(mt * 20);
      updateInvoicePreview();
    });
  }

  if (invBrandSelect) invBrandSelect.addEventListener('change', updateInvoicePreview);
  if (invDealerSelect) invDealerSelect.addEventListener('change', updateInvoicePreview);
  if (invTruckInput) invTruckInput.addEventListener('input', updateInvoicePreview);
  if (invUnloadingCheck) invUnloadingCheck.addEventListener('change', updateInvoicePreview);

  updateInvoicePreview();

  // Official Tax Invoice Modal Generation
  const btnGenerateInv = document.getElementById('btn-generate-sim-invoice');
  const invoiceModal = document.getElementById('invoice-modal');
  if (btnGenerateInv && invoiceModal) {
    btnGenerateInv.addEventListener('click', () => {
      populateTaxInvoiceModal();
      invoiceModal.classList.add('active');
    });
  }

  function populateTaxInvoiceModal() {
    const bags = parseInt(invBagsInput.value, 10) || 500;
    const mt = (bags / 20).toFixed(2);
    const brand = invBrandSelect.value;
    const rate = brandPrices[brand] || 388;
    const totalAmount = bags * (rate + (invUnloadingCheck.checked ? 6 : 0));
    const taxableValue = totalAmount / 1.18;
    const gstVal = totalAmount - taxableValue;

    document.getElementById('tax-modal-dealer').textContent = invDealerSelect.value.split('(')[0].trim();
    document.getElementById('tax-modal-truck').textContent = invTruckInput.value || 'KA-01-AB-4450';
    document.getElementById('tax-modal-brand').textContent = brand;
    document.getElementById('tax-modal-bags').textContent = `${bags.toLocaleString('en-IN')} Bags (${mt} MT)`;
    document.getElementById('tax-modal-rate').textContent = `₹${rate.toFixed(2)}`;
    document.getElementById('tax-modal-taxable').textContent = `₹${Math.round(taxableValue).toLocaleString('en-IN')}`;
    document.getElementById('tax-modal-cgst').textContent = `₹${Math.round(gstVal / 2).toLocaleString('en-IN')}`;
    document.getElementById('tax-modal-sgst').textContent = `₹${Math.round(gstVal / 2).toLocaleString('en-IN')}`;
    document.getElementById('tax-modal-total').textContent = `₹${Math.round(totalAmount).toLocaleString('en-IN')}`;
  }

  // ========================================================================
  // 5. Landed Rate & Freight Engine
  // ========================================================================
  const calcBrand = document.getElementById('calc-brand');
  const calcBags = document.getElementById('calc-bags');
  const calcMt = document.getElementById('calc-mt');
  const calcDistance = document.getElementById('calc-dist');
  const calcFreightRate = document.getElementById('calc-freight');
  const calcUnloading = document.getElementById('calc-unloading');

  const outPerBag = document.getElementById('calc-out-per-bag');
  const outPerMt = document.getElementById('calc-out-per-mt');
  const outFreightTotal = document.getElementById('calc-out-freight-total');
  const outGstTotal = document.getElementById('calc-out-gst-total');
  const outGrandTotal = document.getElementById('calc-out-grand-total');

  function updateLandedRateEngine() {
    if (!calcBrand || !calcBags) return;

    const brand = calcBrand.value;
    const baseBagRate = brandPrices[brand] || 388;
    const bags = parseInt(calcBags.value, 10) || 1000;
    const mt = bags / 20;
    const dist = parseFloat(calcDistance.value) || 0;
    const freightRate = parseFloat(calcFreightRate.value) || 0;
    const includeUnloading = calcUnloading ? calcUnloading.checked : true;
    const unloadingCostPerBag = includeUnloading ? 6 : 0;

    const totalFreight = mt * dist * freightRate;
    const totalUnloading = bags * unloadingCostPerBag;

    const baseExMill = (baseBagRate / 1.18) * bags;
    const totalTaxable = baseExMill + totalFreight + totalUnloading;
    const gst18 = totalTaxable * 0.18;
    const grandTotal = totalTaxable + gst18;

    const finalPerBag = bags > 0 ? grandTotal / bags : 0;
    const finalPerMt = mt > 0 ? grandTotal / mt : 0;

    if (outPerBag) outPerBag.textContent = `₹${finalPerBag.toFixed(2)}`;
    if (outPerMt) outPerMt.textContent = `₹${Math.round(finalPerMt).toLocaleString('en-IN')}`;
    if (outFreightTotal) outFreightTotal.textContent = `₹${Math.round(totalFreight).toLocaleString('en-IN')}`;
    if (outGstTotal) outGstTotal.textContent = `₹${Math.round(gst18).toLocaleString('en-IN')}`;
    if (outGrandTotal) outGrandTotal.textContent = `₹${Math.round(grandTotal).toLocaleString('en-IN')}`;
  }

  if (calcBags && calcMt) {
    calcBags.addEventListener('input', () => {
      calcMt.value = (parseInt(calcBags.value, 10) / 20).toFixed(1);
      updateLandedRateEngine();
    });
    calcMt.addEventListener('input', () => {
      calcBags.value = Math.round(parseFloat(calcMt.value) * 20);
      updateLandedRateEngine();
    });
  }

  if (calcBrand) calcBrand.addEventListener('change', updateLandedRateEngine);
  if (calcDistance) calcDistance.addEventListener('input', updateLandedRateEngine);
  if (calcFreightRate) calcFreightRate.addEventListener('input', updateLandedRateEngine);
  if (calcUnloading) calcUnloading.addEventListener('change', updateLandedRateEngine);

  updateLandedRateEngine();

  // Simulated Rake Intake Button
  const btnInwardRake = document.getElementById('btn-sim-inward-rake');
  const mainGodownStock = document.getElementById('main-godown-stock-val');
  const mainGodownBar = document.getElementById('main-godown-bar');
  if (btnInwardRake) {
    btnInwardRake.addEventListener('click', () => {
      btnInwardRake.disabled = true;
      btnInwardRake.innerHTML = '<span>⏳ Unloading Rake (1,200 Bags)...</span>';
      
      setTimeout(() => {
        let current = parseInt(mainGodownStock.dataset.stock, 10) || 2800;
        current += 1200;
        mainGodownStock.dataset.stock = current;
        mainGodownStock.textContent = `${current.toLocaleString('en-IN')} Bags (${(current/20).toFixed(1)} MT)`;
        if (mainGodownBar) {
          const pct = Math.min(100, Math.round((current / 6000) * 100));
          mainGodownBar.style.width = `${pct}%`;
        }
        btnInwardRake.disabled = false;
        btnInwardRake.innerHTML = '<span>✅ Rake Inward Logged! (+60 MT)</span>';
        showToast('📦 Inward Rake Delivery of 1,200 Bags (60 MT) logged to Main Godown.');
        setTimeout(() => {
          btnInwardRake.innerHTML = '<span>🚂 Log Inward Rake Delivery</span>';
        }, 3000);
      }, 700);
    });
  }

  // ========================================================================
  // 6. WhatsApp Reminders Preview
  // ========================================================================
  const whatsappBtns = document.querySelectorAll('.btn-sim-whatsapp');
  const whatsappModal = document.getElementById('whatsapp-modal');
  const whatsappMsgPreview = document.getElementById('whatsapp-msg-text');

  whatsappBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const row = e.target.closest('tr');
      const dealer = row.dataset.dealer || 'Dealer';
      const balance = row.dataset.balance || '₹3,50,000';
      const days = row.dataset.days || '24';

      const msg = `Dear ${dealer},\n\nThis is a polite reminder from Nandi Traders regarding your outstanding cement supply balance of *${balance}* (overdue by ${days} days).\n\nKindly clear this payment or share the UTR receipt at your earliest convenience to maintain continuous dispatch priority.\n\nBank: HDFC Bank\nA/C: 50200084920199\nIFSC: HDFC0000240\n\nThank you for your business!`;

      if (whatsappMsgPreview) {
        whatsappMsgPreview.textContent = msg;
      }
      if (whatsappModal) {
        whatsappModal.classList.add('active');
      }
    });
  });

  // ========================================================================
  // 7. Interactive Dealership ROI & Financial Impact Calculator
  // ========================================================================
  const sliderBags = document.getElementById('slider-volume');
  const sliderCredit = document.getElementById('slider-credit-days');
  const sliderStaff = document.getElementById('slider-staff');

  const valBags = document.getElementById('val-volume');
  const valCredit = document.getElementById('val-credit-days');
  const valStaff = document.getElementById('val-staff');

  const outRoiTotal = document.getElementById('out-roi-savings');
  const outHoursSaved = document.getElementById('out-hours-saved');
  const outLeakagePrevented = document.getElementById('out-leakage-prevented');

  function updateRoiCalculations() {
    if (!sliderBags) return;

    const bags = parseInt(sliderBags.value, 10);
    const creditDays = parseInt(sliderCredit.value, 10);
    const staff = parseInt(sliderStaff.value, 10);

    valBags.textContent = `${bags.toLocaleString('en-IN')} Bags/mo`;
    valCredit.textContent = `${creditDays} Days`;
    valStaff.textContent = `${staff} Operators`;

    const billsPerMonth = bags / 150;
    const hoursSaved = Math.round((billsPerMonth * 5.5) / 60) + (staff * 12);

    const turnover = bags * 380;
    const leakagePrevented = Math.round(turnover * 0.007);
    const interestSavedOnCredit = Math.round((turnover * (creditDays / 365) * 0.12) * 0.25);

    const totalMonthlyBenefit = leakagePrevented + interestSavedOnCredit + (hoursSaved * 350);

    if (outRoiTotal) {
      outRoiTotal.textContent = `₹${Math.round(totalMonthlyBenefit).toLocaleString('en-IN')}`;
    }
    if (outHoursSaved) {
      outHoursSaved.textContent = `${hoursSaved} hrs/mo`;
    }
    if (outLeakagePrevented) {
      outLeakagePrevented.textContent = `₹${Math.round(leakagePrevented).toLocaleString('en-IN')}`;
    }
  }

  if (sliderBags && sliderCredit && sliderStaff) {
    sliderBags.addEventListener('input', updateRoiCalculations);
    sliderCredit.addEventListener('input', updateRoiCalculations);
    sliderStaff.addEventListener('input', updateRoiCalculations);
    updateRoiCalculations();
  }

  // ========================================================================
  // 8. Lead Consultation & Demo Booking Form Handler
  // ========================================================================
  const leadForm = document.getElementById('demo-lead-form');
  if (leadForm) {
    leadForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const firm = document.getElementById('lead-firm-name').value;
      const phone = document.getElementById('lead-phone').value;
      const city = document.getElementById('lead-city').value;
      const volume = document.getElementById('lead-volume').value;

      showToast(`🎉 Thank you ${firm}! We will reach out to ${phone} within 2 hours.`);
      leadForm.reset();

      const bookedModal = document.getElementById('demo-booked-modal');
      if (bookedModal) {
        document.getElementById('booked-firm-name').textContent = firm;
        document.getElementById('booked-phone').textContent = phone;
        document.getElementById('booked-city').textContent = city;
        document.getElementById('booked-volume').textContent = volume;
        bookedModal.classList.add('active');
      }
    });
  }

  // ========================================================================
  // 9. Modal Handlers
  // ========================================================================
  const closeBtns = document.querySelectorAll('.modal-close-btn, .btn-close-modal');
  closeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
    });
  });

  document.querySelectorAll('.modal-overlay').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('active');
      }
    });
  });

  // ========================================================================
  // 10. Scroll Reveal Animation Observer
  // ========================================================================
  const revealElements = document.querySelectorAll('.scroll-reveal');
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
      }
    });
  }, { threshold: 0.15 });

  revealElements.forEach(el => revealObserver.observe(el));

  // Toast Helper
  function showToast(message) {
    let toast = document.getElementById('site-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'site-toast';
      toast.className = 'toast-msg';
      document.body.appendChild(toast);
    }
    toast.innerHTML = `<span>⚡</span> <span>${message}</span>`;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 4500);
  }
});
