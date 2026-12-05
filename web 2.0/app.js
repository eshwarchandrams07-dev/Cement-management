/**
 * CEMSTEX 2.0 — Marketing Showcase Interactivity
 * Handles product tour tabs, live dual MT/Bag GST calculator, AI Copilot demo,
 * ROI estimator, pricing billing toggle, lead request form, and intro replay.
 */
(function () {
  'use strict';

  function formatINR(num) {
    return '₹' + Math.round(Number(num) || 0).toLocaleString('en-IN');
  }

  document.addEventListener('DOMContentLoaded', () => {
    // 1. Cockpit Tab Switching & Keyboard Navigation
    const tabs = document.querySelectorAll('.cockpit-tab');
    const panels = document.querySelectorAll('.cockpit-panel');

    function activateCockpitTab(tab) {
      const targetId = tab.getAttribute('data-panel');
      tabs.forEach(t => {
        const isCurrent = t === tab;
        t.classList.toggle('active', isCurrent);
        t.setAttribute('aria-selected', String(isCurrent));
      });
      panels.forEach(p => {
        p.classList.remove('active');
        p.classList.remove('bars-animated');
      });
      const target = document.getElementById(targetId);
      if (target) {
        target.classList.add('active');
        if (targetId === 'panel-inventory') {
          requestAnimationFrame(() => target.classList.add('bars-animated'));
        }
      }
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activateCockpitTab(tab));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        activateCockpitTab(tabs[nextIdx]);
        tabs[nextIdx].focus();
      });
    });

    // 2. Live Billing & Landed Rate Calculator (1 MT = 20 Bags)
    const simBrand = document.getElementById('sim-brand');
    const simRate = document.getElementById('sim-rate');
    const simBags = document.getElementById('sim-bags');
    const simMt = document.getElementById('sim-mt');
    const simFreight = document.getElementById('sim-freight');
    const simGst = document.getElementById('sim-gst');

    function recalcBillingPreview() {
      if (!simRate || !simBags || !simMt || !simFreight || !simGst) return;

      const bags = Math.max(1, parseInt(simBags.value, 10) || 0);
      const mt = bags / 20;
      const rate = Math.max(1, parseFloat(simRate.value) || 0);
      const freight = Math.max(0, parseFloat(simFreight.value) || 0);
      const gstRate = Math.max(0, parseFloat(simGst.value) || 18);

      const base = bags * rate;
      const taxable = base + freight;
      const gstAmt = Math.round(taxable * (gstRate / 100));
      const grandTotal = taxable + gstAmt;
      const landedPerBag = grandTotal / bags;
      const landedPerMt = grandTotal / mt;

      const selectedOpt = simBrand ? simBrand.options[simBrand.selectedIndex] : null;
      const brandLabel = selectedOpt ? (selectedOpt.getAttribute('data-name') || 'ACC Concrete+ OPC 53') : 'ACC Concrete+ OPC 53';

      const invBrandEl = document.getElementById('sim-inv-brand');
      const qtyEl = document.getElementById('sim-out-qty');
      const baseEl = document.getElementById('sim-out-base');
      const freightEl = document.getElementById('sim-out-freight');
      const gstLblEl = document.getElementById('sim-out-gst-lbl');
      const gstEl = document.getElementById('sim-out-gst');
      const totalEl = document.getElementById('sim-out-total');
      const landedEl = document.getElementById('sim-out-landed');

      if (invBrandEl) invBrandEl.textContent = brandLabel;
      if (qtyEl) qtyEl.textContent = `${bags.toLocaleString('en-IN')} Bags (${mt.toFixed(2)} MT)`;
      if (baseEl) baseEl.textContent = formatINR(base);
      if (freightEl) freightEl.textContent = formatINR(freight);
      if (gstLblEl) gstLblEl.textContent = `GST (${gstRate}%)`;
      if (gstEl) gstEl.textContent = formatINR(gstAmt);
      if (totalEl) totalEl.textContent = formatINR(grandTotal);
      if (landedEl) {
        landedEl.textContent = `₹${landedPerBag.toFixed(2)} / Bag • ${formatINR(landedPerMt)} / MT`;
      }
    }

    if (simBrand && simRate) {
      simBrand.addEventListener('change', () => {
        simRate.value = simBrand.value;
        recalcBillingPreview();
      });
    }
    if (simBags && simMt) {
      simBags.addEventListener('input', () => {
        const bags = Math.max(0, parseFloat(simBags.value) || 0);
        simMt.value = (bags / 20).toFixed(2);
        recalcBillingPreview();
      });
      simMt.addEventListener('input', () => {
        const mt = Math.max(0, parseFloat(simMt.value) || 0);
        simBags.value = Math.round(mt * 20);
        recalcBillingPreview();
      });
    }
    [simRate, simFreight, simGst].forEach(el => {
      if (el) el.addEventListener('input', recalcBillingPreview);
    });
    recalcBillingPreview();

    // 3. WhatsApp Reminder Preview Highlight
    const waBtn = document.getElementById('btn-sim-wa-remind');
    const waBox = document.getElementById('sim-wa-box');
    if (waBtn && waBox) {
      waBtn.addEventListener('click', () => {
        waBox.classList.add('is-highlighted');
        setTimeout(() => waBox.classList.remove('is-highlighted'), 900);
      });
    }

    // 4. AI Business Copilot Interactive Prompts
    const AI_RESPONSES = {
      dues: `<strong>2 accounts currently have balances past 15 days:</strong><br><br>
        1. <strong>Metro Ready-Mix Concrete Corp</strong> — ₹4,27,904 overdue (30-Day Net, 60% limit utilized).<br>
        2. <strong>Shakti Cement &amp; Steel Traders</strong> — ₹1,40,000 overdue (15-Day Net, Zuari Power PPC indent).<br><br>
        <em>Recommended Action: Send 1-click WhatsApp statements from Dealers &amp; Ledger.</em>`,
      brands: `<strong>Monthly Dispatch Share by Brand:</strong><br><br>
        • <strong>ACC Concrete+ OPC 53</strong> — 42% volume (1,050 MT / 21,000 Bags)<br>
        • <strong>Ramco Super Grade OPC 53</strong> — 31% volume (775 MT / 15,500 Bags)<br>
        • <strong>Priya &amp; Zuari Combined</strong> — 27% volume (675 MT / 13,500 Bags)<br><br>
        <em>Gross turnover up +14.8% vs last month at ₹381.40 average bag realization.</em>`,
      stock: `<strong>1 Grade Below Custom Replenishment Threshold:</strong><br><br>
        • <strong>Zuari Power PPC</strong> — 42 Bags left in Main Shop (threshold set to 50 Bags).<br><br>
        <em>All other 7 active cement grades are healthy (4,000–7,400 bags in stock). Schedule factory rake arrival for Zuari Power PPC.</em>`
    };

    const aiBtns = document.querySelectorAll('.ai-prompt-btn');
    const aiOut = document.getElementById('sim-ai-output');
    aiBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-ai') || 'dues';
        aiBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (aiOut && AI_RESPONSES[key]) {
          aiOut.innerHTML = AI_RESPONSES[key];
        }
      });
    });

    // 5. ROI & Margin Recovery Calculator
    const roiMt = document.getElementById('roi-mt');
    const roiDues = document.getElementById('roi-dues');

    function updateRoi() {
      if (!roiMt || !roiDues) return;
      const mt = parseInt(roiMt.value, 10) || 500;
      const duesLakhs = parseInt(roiDues.value, 10) || 25;
      const bags = mt * 20;

      const mtValEl = document.getElementById('roi-mt-val');
      const duesValEl = document.getElementById('roi-dues-val');
      const monthlyEl = document.getElementById('roi-monthly-savings');
      const annualEl = document.getElementById('roi-annual-savings');
      const hoursEl = document.getElementById('roi-hours');
      const leakageEl = document.getElementById('roi-leakage');

      if (mtValEl) mtValEl.textContent = `${mt.toLocaleString('en-IN')} MT (${bags.toLocaleString('en-IN')} Bags)`;
      if (duesValEl) duesValEl.textContent = `₹${duesLakhs} Lakhs`;

      // Conservative 0.65% freight/rate leakage prevention + 0.5% faster overdue credit recovery + staff time saved
      const turnover = bags * 380;
      const leakageShield = Math.round(turnover * 0.0065 + (duesLakhs * 100000) * 0.005);
      const hoursSaved = Math.max(12, Math.round(mt * 0.045 + 12));
      const laborSaved = hoursSaved * 320;
      const monthlyTotal = leakageShield + laborSaved;
      const annualTotal = monthlyTotal * 12;

      if (monthlyEl) monthlyEl.textContent = formatINR(monthlyTotal);
      if (annualEl) annualEl.textContent = `${formatINR(annualTotal)} / year`;
      if (hoursEl) hoursEl.textContent = `${hoursSaved} hrs/mo`;
      if (leakageEl) leakageEl.textContent = `${formatINR(leakageShield)}/mo`;
    }

    if (roiMt && roiDues) {
      roiMt.addEventListener('input', updateRoi);
      roiDues.addEventListener('input', updateRoi);
      updateRoi();
    }

    // 6. Pricing Billing Toggle (Annual vs Monthly)
    const billingBtn = document.getElementById('btn-billing-toggle');
    const lblMonthly = document.getElementById('lbl-monthly');
    const lblAnnual = document.getElementById('lbl-annual');
    const priceNormal = document.getElementById('price-normal');
    const periodNormal = document.getElementById('period-normal');
    const pricePro = document.getElementById('price-pro');
    const periodPro = document.getElementById('period-pro');
    let isAnnual = true;

    function applyPricing(annual) {
      isAnnual = annual;
      if (billingBtn) {
        billingBtn.classList.toggle('active', annual);
        billingBtn.setAttribute('aria-pressed', String(annual));
      }
      if (lblAnnual) lblAnnual.classList.toggle('active', annual);
      if (lblMonthly) lblMonthly.classList.toggle('active', !annual);

      if (annual) {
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
    }

    if (billingBtn) {
      billingBtn.addEventListener('click', () => applyPricing(!isAnnual));
    }
    if (lblMonthly) lblMonthly.addEventListener('click', () => applyPricing(false));
    if (lblAnnual) lblAnnual.addEventListener('click', () => applyPricing(true));

    // 7. Lead Form & Key Delivery WhatsApp Handler (+91 6362115971)
    const KEY_DESK_WA = '916362115971';
    const leadForm = document.getElementById('lead-form');
    const leadPlanSelect = document.getElementById('lead-plan');
    const leadFirmInput = document.getElementById('lead-firm');
    const confirmBox = document.getElementById('lead-confirmation');
    const confirmText = document.getElementById('lead-confirm-text');
    const waLink = document.getElementById('lead-wa-link');

    document.querySelectorAll('[data-plan-select]').forEach(trigger => {
      trigger.addEventListener('click', () => {
        const chosenPlan = trigger.getAttribute('data-plan-select');
        if (leadPlanSelect && chosenPlan) {
          leadPlanSelect.value = chosenPlan;
        }
        setTimeout(() => {
          if (leadFirmInput) leadFirmInput.focus({ preventScroll: true });
        }, 420);
      });
    });

    if (leadForm) {
      leadForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const firm = (document.getElementById('lead-firm')?.value || '').trim();
        const rawPlan = leadPlanSelect ? leadPlanSelect.value : '14-Day Free Trial Key';
        const plan = (rawPlan === 'Normal Plan' || rawPlan === 'AI + Cloud Backup Pro')
          ? `${rawPlan} (${isAnnual ? 'Annual' : 'Monthly'})`
          : rawPlan;
        const name = (document.getElementById('lead-name')?.value || '').trim();
        const phone = (document.getElementById('lead-phone')?.value || '').trim();
        const city = (document.getElementById('lead-city')?.value || '').trim();

        if (confirmText) {
          confirmText.textContent = `Request ready for ${firm} — ${plan} (${city}). Send on WhatsApp or call +91 63621 15971 for key delivery (${name}, ${phone}).`;
        }
        if (waLink) {
          const msg = encodeURIComponent(
            `Hello CEMSTEX Team,\nI would like a demo & key delivery for CemSteax 2.0.\n\n` +
            `Selection: ${plan}\nFirm: ${firm}\nContact: ${name}\nPhone: ${phone}\nCity: ${city}`
          );
          waLink.href = `https://wa.me/${KEY_DESK_WA}?text=${msg}`;
        }
        if (confirmBox) confirmBox.hidden = false;
        leadForm.reset();
        if (leadPlanSelect) leadPlanSelect.value = rawPlan;
      });
    }

    // 8. Replay Shatter Intro Buttons
    ['btn-replay-shatter', 'btn-footer-replay'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          if (typeof window.replayCemstexShatter === 'function') {
            window.replayCemstexShatter();
          }
        });
      }
    });

    // 9. Continuous Scroll-Scrubbed Text & Content Emergence + Animated Counters
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function animateCounter(el) {
      if (!el || el.dataset.counted === '1') return;
      el.dataset.counted = '1';
      const target = parseFloat(el.getAttribute('data-target') || '0');
      const suffix = el.getAttribute('data-suffix') || '';
      if (reducedMotion || !target) {
        el.textContent = `${target}${suffix}`;
        return;
      }
      const duration = 720;
      const start = performance.now();
      function step(now) {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = Math.round(target * eased);
        el.textContent = `${val}${suffix}`;
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    // Tag all text headings, copy blocks, list bullets & feature cards below the opening story for delayed scroll emergence
    const scrubSpecs = [
      { sel: '#hero .eyebrow-pill', dir: 'left', offset: 0 },
      { sel: '#hero .hero-title', dir: 'left', offset: 45 },
      { sel: '#hero .hero-lead', dir: 'left', offset: 95 },
      { sel: '#hero .hero-cta-row', dir: 'left', offset: 145 },
      { sel: '#hero .hero-proof-strip', dir: 'left', offset: 190 },
      { sel: '#hero .hero-visual', dir: 'right', offset: 80 },
      { sel: '.pillar-tile', stagger: 50, mod: 3 },
      { sel: '.section-head .section-tag', offset: 0 },
      { sel: '.section-head .section-title', offset: 48 },
      { sel: '.section-head .section-sub', offset: 96 },
      { sel: '.section-head .billing-toggle', offset: 135 },
      { sel: '.compare-header', offset: 10 },
      { sel: '.compare-list li', stagger: 34, perParent: true },
      { sel: '.cockpit-tabs', offset: 30 },
      { sel: '.cockpit-stage', offset: 85 },
      { sel: '.roi-left .section-tag, .roi-left .section-title, .roi-desc, .slider-group, .roi-right', stagger: 44 },
      { sel: '.price-card', stagger: 24, perParent: true },
      { sel: '.dl-card', stagger: 55, perParent: true },
      { sel: '.key-desk-bar', offset: 75 },
      { sel: '.cta-copy .section-tag, .cta-copy h2, .cta-copy p, .cta-checks li, .cta-direct-contact, .lead-form', stagger: 35 }
    ];

    const scrubItems = [];
    const seenScrub = new Set();
    scrubSpecs.forEach(spec => {
      const nodes = document.querySelectorAll(spec.sel);
      const parentCounts = new WeakMap();
      nodes.forEach((el, idx) => {
        if (seenScrub.has(el)) return;
        seenScrub.add(el);
        el.classList.add('scroll-text');
        if (spec.dir === 'left') el.classList.add('scroll-from-left');
        if (spec.dir === 'right') el.classList.add('scroll-from-right');

        let stepIdx = idx;
        if (spec.perParent && el.parentElement) {
          stepIdx = parentCounts.get(el.parentElement) || 0;
          parentCounts.set(el.parentElement, stepIdx + 1);
        }
        if (spec.mod) {
          stepIdx = stepIdx % spec.mod;
        }

        const inPricing = Boolean(el.closest('#pricing'));
        let delayPx = Math.min(135, (spec.offset || 0) + (spec.stagger ? stepIdx * spec.stagger : 0));
        if (inPricing) {
          delayPx = Math.round(delayPx * 0.25);
        }
        if (reducedMotion) {
          el.style.setProperty('--scroll-p', '1');
          el.classList.add('is-settled');
          el.querySelectorAll('.count-up').forEach(animateCounter);
        } else {
          el.style.setProperty('--scroll-p', '0');
        }
        scrubItems.push({ el, delayPx, subtle: inPricing, currP: reducedMotion ? 1 : 0, targetP: reducedMotion ? 1 : 0 });
      });
    });

    let scrubRafId = null;
    let lastScrubTime = 0;

    function applyScrubProgress(item, val) {
      const clamped = Math.max(0, Math.min(1, val));
      const eased = 1 - Math.pow(1 - clamped, 2.2);
      item.el.style.setProperty('--scroll-p', eased.toFixed(3));
      item.el.classList.toggle('is-settled', clamped >= 0.995);

      if (eased >= 0.45) {
        item.el.querySelectorAll('.count-up').forEach(animateCounter);
      }
    }

    function stepScrubAnimation(now) {
      scrubRafId = null;
      const dt = lastScrubTime ? Math.min(0.05, Math.max(0.004, (now - lastScrubTime) / 1000)) : 0.016;
      lastScrubTime = now;

      let stillMoving = false;
      for (const item of scrubItems) {
        const diff = item.targetP - item.currP;
        if (Math.abs(diff) <= 0.002) {
          if (item.currP !== item.targetP) {
            item.currP = item.targetP;
            applyScrubProgress(item, item.currP);
          }
          continue;
        }

        // Trailing inertial delay: unhurried glide in, crisper settle on pricing cards & upward scroll
        const speed = item.subtle
          ? (diff > 0 ? 11.5 : 14.0)
          : (diff > 0 ? 7.2 : 12.0);
        const factor = 1 - Math.exp(-dt * speed);
        item.currP += diff * factor;
        applyScrubProgress(item, item.currP);
        stillMoving = true;
      }

      if (stillMoving) {
        scrubRafId = requestAnimationFrame(stepScrubAnimation);
      } else {
        lastScrubTime = 0;
      }
    }

    function updateScrollTextScrub(vh, atPageBottom, immediate) {
      if (reducedMotion) return;
      // Emerge early inside the lower viewport while keeping staggered scroll flow
      const startY = vh * 0.91;
      const pricingStartY = vh * 0.95;
      const spanY = Math.max(130, vh * 0.25);
      const pricingSpanY = Math.max(100, spanY * 0.72);
      const delayScale = Math.min(1, vh / 860) * 0.72;

      for (const item of scrubItems) {
        const rect = item.el.getBoundingClientRect();
        let p;
        if (atPageBottom && rect.top < vh * 0.99) {
          p = 1;
        } else if (item.subtle) {
          const effectiveStart = pricingStartY - item.delayPx * delayScale;
          p = (effectiveStart - rect.top) / pricingSpanY;
          p = Math.max(0, Math.min(1, p));
        } else {
          const effectiveStart = startY - item.delayPx * delayScale;
          p = (effectiveStart - rect.top) / spanY;
          p = Math.max(0, Math.min(1, p));
        }

        item.targetP = p;
        if (immediate === true) {
          item.currP = p;
          applyScrubProgress(item, p);
        }
      }

      if (immediate !== true && !scrubRafId) {
        lastScrubTime = 0;
        scrubRafId = requestAnimationFrame(stepScrubAnimation);
      }
    }

    // 10. Header Compression, Dynamic Top-Header Chapter & Parallax
    const headerEl = document.getElementById('site-header');
    const headerChapterBtn = document.getElementById('header-chapter-btn');
    const headerChapterMenu = document.getElementById('header-chapter-menu');
    const headerChapterWrap = document.getElementById('header-chapter-wrap');
    const hcNumEl = document.getElementById('hc-num');
    const hcTitleEl = document.getElementById('hc-title');
    const hcSectionProgressEl = document.getElementById('hc-section-progress');
    const heroSectionEl = document.getElementById('hero');
    const chapterSections = Array.from(document.querySelectorAll('section[data-chapter]'));
    const menuAnchors = headerChapterMenu
      ? Array.from(headerChapterMenu.querySelectorAll('a[data-target]'))
      : [];

    let scrollTicking = false;
    let currentChapterId = null;
    let titleSwapTimer = null;

    function setHeaderChapter(id, chNum, chTitle) {
      if (hcNumEl && hcNumEl.textContent !== chNum) {
        hcNumEl.textContent = chNum;
      }

      if (hcTitleEl && currentChapterId !== id) {
        currentChapterId = id;
        if (reducedMotion || !hcTitleEl.textContent) {
          hcTitleEl.textContent = chTitle;
          hcTitleEl.classList.remove('is-exiting', 'is-entering');
        } else {
          clearTimeout(titleSwapTimer);
          hcTitleEl.classList.remove('is-entering');
          hcTitleEl.classList.add('is-exiting');
          titleSwapTimer = setTimeout(() => {
            hcTitleEl.textContent = chTitle;
            hcTitleEl.classList.remove('is-exiting');
            hcTitleEl.classList.add('is-entering');
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                hcTitleEl.classList.remove('is-entering');
              });
            });
          }, 140);
        }
      }

      menuAnchors.forEach(a => {
        a.classList.toggle('is-active', a.getAttribute('data-target') === id);
      });
    }

    function closeChapterMenu() {
      if (headerChapterMenu) headerChapterMenu.hidden = true;
      if (headerChapterBtn) headerChapterBtn.setAttribute('aria-expanded', 'false');
    }

    if (headerChapterBtn && headerChapterMenu) {
      headerChapterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = headerChapterMenu.hidden;
        headerChapterMenu.hidden = !willOpen;
        headerChapterBtn.setAttribute('aria-expanded', String(willOpen));
      });

      menuAnchors.forEach(a => {
        a.addEventListener('click', () => closeChapterMenu());
      });

      document.addEventListener('click', (e) => {
        if (headerChapterWrap && !headerChapterWrap.contains(e.target)) {
          closeChapterMenu();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeChapterMenu();
      });
    }

    function updateScrollEffects(immediate) {
      scrollTicking = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;

      if (headerEl) {
        headerEl.classList.toggle('is-scrolled', scrollY > 36);
      }

      if (!reducedMotion) {
        document.documentElement.style.setProperty('--scroll-y', String(Math.round(scrollY)));
        if (heroSectionEl) {
          const rect = heroSectionEl.getBoundingClientRect();
          const centerOffset = (window.innerHeight * 0.5 - (rect.top + rect.height * 0.5)) / Math.max(1, window.innerHeight);
          const clamped = Math.max(-1, Math.min(1, centerOffset));
          heroSectionEl.style.setProperty('--hero-p', clamped.toFixed(3));
        }
      }

      // Keep the current section name displayed until its content has scrolled past the header
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 66;
      const boundaryY = headerHeight + 80;
      const atPageBottom = (scrollY + vh) >= (document.documentElement.scrollHeight - 24);

      updateScrollTextScrub(vh, atPageBottom, immediate === true);

      let activeSec = chapterSections[0] || null;
      if (atPageBottom && chapterSections.length > 0) {
        activeSec = chapterSections[chapterSections.length - 1];
      } else {
        for (const sec of chapterSections) {
          const rect = sec.getBoundingClientRect();
          if (rect.bottom > boundaryY) {
            activeSec = sec;
            break;
          }
        }
      }

      if (activeSec) {
        const chNum = activeSec.getAttribute('data-chapter') || '01';
        const chTitle = activeSec.getAttribute('data-title') || '';
        setHeaderChapter(activeSec.id, chNum, chTitle);

        if (hcSectionProgressEl) {
          const rect = activeSec.getBoundingClientRect();
          const secProgress = atPageBottom
            ? 100
            : Math.min(100, Math.max(0, ((boundaryY - rect.top) / Math.max(1, rect.height - 60)) * 100));
          hcSectionProgressEl.style.width = `${secProgress.toFixed(1)}%`;
        }
      }
    }

    function requestScrollUpdate() {
      if (!scrollTicking) {
        scrollTicking = true;
        requestAnimationFrame(updateScrollEffects);
      }
    }

    window.addEventListener('scroll', requestScrollUpdate, { passive: true });
    window.addEventListener('resize', requestScrollUpdate, { passive: true });
    window.addEventListener('cemstex:entered', requestScrollUpdate);
    updateScrollEffects(true);

    // 11. Subtle Pointer Crimson Rim Spotlight on Cards
    if (!reducedMotion) {
      document.querySelectorAll('.spotlight-card').forEach(card => {
        card.addEventListener('pointermove', (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
          card.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
        });
      });
    }
  });
})();
