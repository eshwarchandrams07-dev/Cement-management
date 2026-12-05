/**
 * Nandi Traders - AI Business Assistant Frontend Module
 * Connects the business owner to Google Gemini with real-time SQLite tool use
 */

import { isMobileReadOnly, escapeHTML } from './state.js';

let conversationHistory = [];
let isConfigured = false;
let hasAiAccess = true;

export function initAssistant() {
  if (isMobileReadOnly()) {
    const widget = document.getElementById('ai-floating-widget');
    if (widget) widget.style.display = 'none';
    return;
  }
  setupAssistantUI();
  checkAssistantStatus();
  setupAssistantListeners();
}

/**
 * Check if Gemini API Key is configured on the backend
 */
/**
 * Check if AI API Key is configured on the backend
 */
export async function checkAssistantStatus() {
  try {
    const res = await fetch('/api/ai/status');
    const data = await res.json();
    isConfigured = data.configured;
    const hasAI = data.hasAI !== false; // defaults to true unless explicitly false
    hasAiAccess = hasAI;

    const statusBadge = document.getElementById('ai-status-badge');
    const keyBanner = document.getElementById('ai-key-banner');
    const configuredKeyRow = document.getElementById('ai-configured-key-row');
    const maskedKeyDisplay = document.getElementById('ai-masked-key-display');
    const keyStatusText = document.getElementById('ai-key-status-text');
    const fabBadge = document.getElementById('ai-fab-badge');
    const headerSubtitle = document.getElementById('ai-chat-header-subtitle');
    const activeProvLabel = document.getElementById('ai-active-provider-label');
    const chatProviderSelect = document.getElementById('ai-provider-select');
    const settingsProviderSelect = document.getElementById('settings-ai-provider-select');
    const chatInput = document.getElementById('ai-chat-input');
    const chatSubmit = document.getElementById('btn-send-ai-query');

    if (fabBadge) {
      if (!hasAI) {
        fabBadge.textContent = '🔒 AI';
      } else if (isConfigured) {
        fabBadge.textContent = data.providerId === 'anthropic' ? 'Claude' 
          : data.providerId === 'xai' ? 'Grok' 
          : data.providerId === 'openai' ? 'OpenAI' 
          : 'Gemini';
      } else {
        fabBadge.textContent = 'AI';
      }
    }

    if (headerSubtitle) {
      if (!hasAI) {
        headerSubtitle.textContent = '🔒 Locked on Normal Plan — Upgrade to Unlock';
      } else {
        headerSubtitle.textContent = isConfigured 
          ? `Live SQLite Insights via ${data.provider}` 
          : 'Live SQLite Insights (Offline Local)';
      }
    }

    if (statusBadge) {
      if (!hasAI) {
        statusBadge.innerHTML = `<span class="status-dot red"></span> 🔒 Locked (Normal Plan)`;
        statusBadge.className = 'badge badge-danger';
        statusBadge.title = 'AI Assistant is exclusive to the AI + Online Backup Plan. Upgrade license to unlock.';
      } else if (isConfigured) {
        statusBadge.innerHTML = `<span class="status-dot green"></span> ${escapeHTML(data.providerIcon || '🤖')} ${escapeHTML(data.provider)}`;
        statusBadge.className = 'badge badge-success';
        statusBadge.title = `${data.provider} Active (${data.model}, ${data.maskedKey || ''}). Click to manage key.`;
      } else if (data.localEngineAvailable) {
        statusBadge.innerHTML = `<span class="status-dot green"></span> ⚡ Local Engine Active`;
        statusBadge.className = 'badge badge-success';
        statusBadge.title = 'Local offline SQLite engine active. Click to configure AI key.';
      } else {
        statusBadge.innerHTML = `<span class="status-dot yellow"></span> API Key Needed`;
        statusBadge.className = 'badge badge-warning';
        statusBadge.title = 'Click to configure AI API key.';
      }
    }

    if (!hasAI) {
      if (chatInput) {
        chatInput.disabled = true;
        chatInput.placeholder = '🔒 AI Assistant requires AI + Online Backup Plan';
      }
      if (chatSubmit) {
        chatSubmit.disabled = true;
      }
      setupAssistantUI(false);
    } else {
      if (chatInput && chatInput.placeholder.includes('🔒')) {
        chatInput.disabled = false;
        chatInput.placeholder = 'Ask about cement stock, dues, or sales...';
      }
      if (chatSubmit) chatSubmit.disabled = false;
    }

    if (chatProviderSelect && isConfigured && data.providerId) {
      chatProviderSelect.value = data.providerId;
    }
    if (settingsProviderSelect && isConfigured && data.providerId) {
      settingsProviderSelect.value = data.providerId;
    }

    if (configuredKeyRow) {
      if (isConfigured && data.maskedKey) {
        configuredKeyRow.style.display = 'flex';
        if (maskedKeyDisplay) maskedKeyDisplay.textContent = data.maskedKey;
        if (activeProvLabel) activeProvLabel.textContent = `${data.providerIcon || ''} ${data.provider} (${data.model})`;
        if (keyStatusText) {
          keyStatusText.innerHTML = `${escapeHTML(data.providerIcon || '🤖')} <strong>${escapeHTML(data.provider)}</strong> is active (${escapeHTML(data.model)}). Update or remove your key below:`;
        }
      } else {
        configuredKeyRow.style.display = 'none';
        if (keyStatusText) {
          keyStatusText.textContent = `Standard queries run 100% offline via local SQLite. (Optional) Provide any AI API key (Claude, Gemini, Grok, OpenAI) for open-ended conversation:`;
        }
      }
    }

    // Update settings tab badge if present
    const settingsBadge = document.getElementById('settings-ai-status-badge');
    const settingsRemoveBtn = document.getElementById('btn-settings-remove-gemini-key');
    const settingsKeyInput = document.getElementById('settings-gemini-key-input');
    if (settingsBadge) {
      if (isConfigured) {
        settingsBadge.innerHTML = `🟢 ${escapeHTML(data.providerIcon || '🤖')} ${escapeHTML(data.provider)} Active (${escapeHTML(data.model)})`;
        settingsBadge.className = 'badge badge-success';
        if (settingsRemoveBtn) settingsRemoveBtn.style.display = 'inline-flex';
        if (settingsKeyInput) settingsKeyInput.placeholder = `Current: ${data.maskedKey || 'Configured'} (${data.provider})`;
      } else {
        settingsBadge.innerHTML = `⚡ Offline Local Engine Active`;
        settingsBadge.className = 'badge badge-info';
        if (settingsRemoveBtn) settingsRemoveBtn.style.display = 'none';
        if (settingsKeyInput) settingsKeyInput.placeholder = 'Paste any API key (sk-ant-..., AIzaSy..., xai-..., sk-...)';
      }
    }
  } catch (err) {
    console.error('Failed to check AI assistant status:', err);
  }
}

/**
 * Set up DOM elements & initial welcome message
 */
function setupAssistantUI(hasAI = true) {
  const chatContainer = document.getElementById('ai-chat-messages');
  if (!chatContainer) return;

  if (!hasAI) {
    chatContainer.innerHTML = `
      <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 8px; padding: 20px; margin: 12px; text-align: center;">
        <div style="font-size: 32px; margin-bottom: 8px;">🔒</div>
        <h3 style="font-size: 15px; font-weight: 800; color: #ef4444; margin-bottom: 6px;">AI Business Assistant Locked</h3>
        <p style="font-size: 12px; color: var(--text-secondary); line-height: 1.5; margin-bottom: 14px;">
          The Universal Multi-Model AI Assistant (Gemini, Claude, ChatGPT, Grok) and natural language SQLite analytics are exclusive to the <strong>AI + Online Backup Plan</strong>.
        </p>
        <div style="background: var(--bg-surface-elevated, #1e293b); padding: 12px; border-radius: 6px; font-size: 11.5px; margin-bottom: 16px; text-align: left; color: var(--text-muted); line-height: 1.6;">
          <div>✨ <strong>Instant Business Intelligence:</strong></div>
          <div>• "Who owes the most past 30 days?"</div>
          <div>• "What was my profit margin on ACC vs Zuari this week?"</div>
          <div>• "Forecast bags needed for site dispatches tomorrow"</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" onclick="if(window.openLicenseModal){window.openLicenseModal()}else{document.querySelector('[data-tab=\\'settings\\']').click()}">
          🔑 Upgrade License Key
        </button>
      </div>
    `;
    return;
  }

  if (chatContainer.children.length === 0) {
    appendAssistantMessage({
      text: "Hello! I am your AI Business Assistant for CemSteax.\n\n⚡ **Local SQLite Engine is active** — you can ask about debtors, dues, cement stock, spot prices, fleet status, and sales in plain English without an API key.",
      tools: [],
      engine: 'local',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  }
}

/**
 * Set up listeners for form submission, quick chips, and API key setup
 */
function setupAssistantListeners() {
  const form = document.getElementById('ai-chat-form');
  const input = document.getElementById('ai-chat-input');
  const chips = document.querySelectorAll('.ai-prompt-chip');
  const saveKeyBtn = document.getElementById('btn-save-ai-key');
  const testKeyBtn = document.getElementById('btn-test-ai-key');
  const removeKeyBtn = document.getElementById('btn-remove-ai-key');
  const keyInput = document.getElementById('ai-key-input');
  const providerSelect = document.getElementById('ai-provider-select');
  const keyBanner = document.getElementById('ai-key-banner');
  const toggleKeyBannerBtn = document.getElementById('btn-toggle-ai-key-settings');
  const hideKeyBannerBtn = document.getElementById('btn-hide-ai-key-banner');
  const toggleKeyVisibilityBtn = document.getElementById('btn-toggle-key-visibility');
  const statusBadge = document.getElementById('ai-status-badge');
  const clearBtn = document.getElementById('btn-clear-ai-chat');
  const logsToggleBtn = document.getElementById('btn-toggle-ai-logs');

  const fabBtn = document.getElementById('btn-ai-fab');
  const chatWindow = document.getElementById('ai-chat-window');
  const closeBtn = document.getElementById('btn-close-ai-chat');
  const qaAiBtn = document.getElementById('btn-qa-ai-assistant');

  // Dynamic placeholder based on provider
  const updatePlaceholder = () => {
    if (!keyInput || !providerSelect) return;
    const p = providerSelect.value;
    if (p === 'anthropic') keyInput.placeholder = 'sk-ant-api03-...';
    else if (p === 'gemini') keyInput.placeholder = 'AIzaSy...';
    else if (p === 'xai') keyInput.placeholder = 'xai-...';
    else if (p === 'openai') keyInput.placeholder = 'sk-proj-...';
    else keyInput.placeholder = 'Paste any key (sk-ant-..., AIzaSy..., xai-..., sk-...)';
  };

  if (providerSelect) {
    providerSelect.addEventListener('change', updatePlaceholder);
  }

  // Auto-detect provider when typing
  if (keyInput && providerSelect) {
    keyInput.addEventListener('input', () => {
      const val = keyInput.value.trim();
      if (val.startsWith('sk-ant-')) providerSelect.value = 'anthropic';
      else if (val.startsWith('xai-')) providerSelect.value = 'xai';
      else if (val.startsWith('AIzaSy')) providerSelect.value = 'gemini';
      else if (val.startsWith('sk-') && !val.startsWith('sk-ant-')) providerSelect.value = 'openai';
    });
  }

  // Toggle chat window with FAB
  if (fabBtn && chatWindow) {
    fabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = chatWindow.classList.toggle('active');
      if (isOpen && input) {
        setTimeout(() => input.focus(), 150);
      }
    });
  }

  // Dashboard Quick Action "Ask AI" button
  if (qaAiBtn && chatWindow) {
    qaAiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      chatWindow.classList.add('active');
      if (input) {
        setTimeout(() => input.focus(), 150);
      }
    });
  }

  // Close button in header
  if (closeBtn && chatWindow) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      chatWindow.classList.remove('active');
    });
  }

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && chatWindow && chatWindow.classList.contains('active')) {
      chatWindow.classList.remove('active');
    }
  });

  // Close when clicking outside floating widget
  document.addEventListener('click', (e) => {
    if (chatWindow && chatWindow.classList.contains('active')) {
      const widget = document.getElementById('ai-floating-widget');
      if (
        widget && 
        !widget.contains(e.target) && 
        !e.target.closest('#btn-qa-ai-assistant') && 
        !e.target.closest('.modal-overlay') && 
        !e.target.closest('#ai-logs-modal')
      ) {
        chatWindow.classList.remove('active');
      }
    }
  });

  // Submit question
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const question = input.value.trim();
      if (!question) return;

      input.value = '';
      await handleUserQuery(question);
    });
  }

  // Quick prompt chips
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      if (chatWindow) chatWindow.classList.add('active');
      const prompt = chip.getAttribute('data-prompt') || chip.textContent.trim();
      if (input) {
        input.value = prompt;
        input.focus();
      }
      handleUserQuery(prompt);
    });
  });

  // Toggle API Key Banner Visibility
  const toggleKeyBanner = () => {
    if (!keyBanner) return;
    const isHidden = keyBanner.style.display === 'none' || !keyBanner.style.display;
    keyBanner.style.display = isHidden ? 'block' : 'none';
    if (isHidden && keyInput) {
      setTimeout(() => keyInput.focus(), 100);
    }
  };

  if (toggleKeyBannerBtn) {
    toggleKeyBannerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleKeyBanner();
    });
  }

  if (statusBadge) {
    statusBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleKeyBanner();
    });
  }

  if (hideKeyBannerBtn && keyBanner) {
    hideKeyBannerBtn.addEventListener('click', () => {
      keyBanner.style.display = 'none';
    });
  }

  // Toggle Password Visibility in Key Input
  if (toggleKeyVisibilityBtn && keyInput) {
    toggleKeyVisibilityBtn.addEventListener('click', () => {
      const isPass = keyInput.type === 'password';
      keyInput.type = isPass ? 'text' : 'password';
      toggleKeyVisibilityBtn.textContent = isPass ? '🙈' : '👁️';
    });
  }

  // Save AI API Key
  const handleSaveKey = async () => {
    if (!keyInput) return;
    const key = keyInput.value.trim();
    if (!key) {
      window.showToast('Please enter an AI API key (e.g. sk-ant-..., AIzaSy..., xai-..., sk-...)', 'warning');
      return;
    }

    const provider = providerSelect ? providerSelect.value : 'auto';

    try {
      if (saveKeyBtn) {
        saveKeyBtn.disabled = true;
        saveKeyBtn.textContent = 'Saving...';
      }

      const res = await fetch('/api/ai/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key, provider })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        window.showToast(data.message || `✅ ${data.provider || 'AI'} Key saved!`, 'success');
        keyInput.value = '';
        await checkAssistantStatus();
      } else {
        window.showToast(data.error || data.message || 'Failed to save AI key', 'danger');
      }
    } catch (err) {
      window.showToast('Error saving API key: ' + err.message, 'danger');
    } finally {
      if (saveKeyBtn) {
        saveKeyBtn.disabled = false;
        saveKeyBtn.textContent = '💾 Save';
      }
    }
  };

  if (saveKeyBtn) {
    saveKeyBtn.addEventListener('click', handleSaveKey);
  }

  if (keyInput) {
    keyInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSaveKey();
      }
    });
  }

  // Test AI API Key
  if (testKeyBtn) {
    testKeyBtn.addEventListener('click', async () => {
      const keyVal = keyInput ? keyInput.value.trim() : '';
      const provider = providerSelect ? providerSelect.value : 'auto';
      try {
        testKeyBtn.disabled = true;
        testKeyBtn.textContent = 'Testing...';

        const res = await fetch('/api/ai/key/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: keyVal || undefined, provider })
        });
        const data = await res.json();

        if (res.ok && data.success) {
          window.showToast(`✅ ${data.message || 'API key is verified and operational!'}`, 'success');
        } else {
          window.showToast(`❌ Verification failed: ${data.error || 'Invalid API key or network error'}`, 'danger');
        }
      } catch (err) {
        window.showToast(`Error testing key: ${err.message}`, 'danger');
      } finally {
        testKeyBtn.disabled = false;
        testKeyBtn.textContent = '🧪 Test';
      }
    });
  }

  // Remove AI API Key
  if (removeKeyBtn) {
    removeKeyBtn.addEventListener('click', async () => {
      if (!confirm('Are you sure you want to remove the AI API key and switch back to 100% offline local SQLite mode?')) {
        return;
      }

      try {
        removeKeyBtn.disabled = true;
        removeKeyBtn.textContent = 'Removing...';

        const res = await fetch('/api/ai/key', { method: 'DELETE' });
        const data = await res.json();

        if (res.ok && data.success) {
          window.showToast('AI API key removed. Switched to offline local engine.', 'info');
          if (keyInput) keyInput.value = '';
          await checkAssistantStatus();
        } else {
          window.showToast(data.error || 'Failed to remove API key', 'danger');
        }
      } catch (err) {
        window.showToast(`Error removing API key: ${err.message}`, 'danger');
      } finally {
        removeKeyBtn.disabled = false;
        removeKeyBtn.textContent = 'Remove Key';
      }
    });
  }

  // Clear chat
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      conversationHistory = [];
      const chatContainer = document.getElementById('ai-chat-messages');
      if (chatContainer) chatContainer.innerHTML = '';
      setupAssistantUI(hasAiAccess);
      window.showToast('Chat history cleared', 'info');
    });
  }

  // View audit logs
  if (logsToggleBtn) {
    logsToggleBtn.addEventListener('click', () => {
      showAuditLogsModal();
    });
  }
}

/**
 * Handle user question submission
 */
async function handleUserQuery(question) {
  const chatContainer = document.getElementById('ai-chat-messages');
  const input = document.getElementById('ai-chat-input');
  const submitBtn = document.getElementById('btn-send-ai-query');

  // Append user message
  appendUserMessage(question);

  // Scroll to bottom
  chatContainer.scrollTop = chatContainer.scrollHeight;

  // Show thinking indicator
  const thinkingId = 'thinking-' + Date.now();
  appendThinkingIndicator(thinkingId);
  chatContainer.scrollTop = chatContainer.scrollHeight;

  if (input) input.disabled = true;
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch('/api/ai/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        history: conversationHistory.slice(-6) // Keep last 3 turns
      })
    });

    const data = await res.json();
    removeThinkingIndicator(thinkingId);

    if (data.success) {
      appendAssistantMessage({
        text: data.answer,
        tools: data.toolsCalled || [],
        engine: data.engine || 'local',
        note: data.note,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });

      // Update history for conversational multi-turn (e.g. clarification)
      conversationHistory.push({ role: 'user', content: question });
      conversationHistory.push({ role: 'assistant', content: data.answer });
    } else if (data.error === 'PLAN_UPGRADE_REQUIRED') {
      appendAssistantMessage({
        text: `🔒 **Plan Upgrade Required**\n\n${data.message || 'AI Business Assistant is exclusive to the AI + Online Backup Plan.'}\n\n👉 Upgrade your license key or contact support to unlock this capability.`,
        tools: [],
        isError: true,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
    } else if (data.error === 'API_KEY_MISSING') {
      appendAssistantMessage({
        text: "Google Gemini API Key is not configured yet. Please enter your API key in the banner above or add GEMINI_API_KEY to your .env file.",
        tools: [],
        isError: true,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      const keyBanner = document.getElementById('ai-key-banner');
      if (keyBanner) keyBanner.style.display = 'block';
    } else {
      appendAssistantMessage({
        text: `Error: ${data.message || 'Unable to process query.'}`,
        tools: [],
        isError: true,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
    }
  } catch (err) {
    removeThinkingIndicator(thinkingId);
    appendAssistantMessage({
      text: `Network error: ${err.message}. Please check if the server is running.`,
      tools: [],
      isError: true,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  } finally {
    if (input) {
      input.disabled = false;
      input.focus();
    }
    if (submitBtn) submitBtn.disabled = false;
    chatContainer.scrollTop = chatContainer.scrollHeight;
  }
}

/**
 * Append User Message Bubble
 */
function appendUserMessage(text) {
  const chatContainer = document.getElementById('ai-chat-messages');
  const div = document.createElement('div');
  div.className = 'ai-msg-wrapper user';
  div.innerHTML = `
    <div class="ai-msg user">
      <div class="ai-msg-text">${escapeHTML(text)}</div>
      <div class="ai-msg-meta">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
    </div>
  `;
  chatContainer.appendChild(div);
}

/**
 * Append Assistant Message Bubble with Tools Called badge
 */
function appendAssistantMessage({ text, tools = [], engine = 'local', note, timestamp, isError = false }) {
  const chatContainer = document.getElementById('ai-chat-messages');
  const div = document.createElement('div');
  div.className = 'ai-msg-wrapper assistant';

  let toolsHTML = '';
  if (engine === 'local' || engine === 'local_fallback') {
    toolsHTML = `
      <div class="ai-tools-used">
        <span class="ai-tool-badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3);" title="Processed instantly via local SQLite database">⚡ Local Engine</span>
        ${tools.map(t => `<span class="ai-tool-badge" title="Query parameters: ${escapeHTML(JSON.stringify(t.input || {}))}">📊 ${escapeHTML(t.tool || t)}</span>`).join('')}
      </div>
    `;
  } else if (tools && tools.length > 0) {
    toolsHTML = `
      <div class="ai-tools-used">
        ${tools.map(t => `<span class="ai-tool-badge" title="Query parameters: ${escapeHTML(JSON.stringify(t.input))}">⚡ ${escapeHTML(t.tool)}</span>`).join('')}
      </div>
    `;
  }

  let noteHTML = '';
  if (note) {
    noteHTML = `<div style="font-size: 11px; color: var(--text-muted); margin-top: 4px; font-style: italic;">ℹ️ ${escapeHTML(note)}</div>`;
  }

  div.innerHTML = `
    <div class="ai-avatar">🤖</div>
    <div class="ai-msg assistant ${isError ? 'error' : ''}">
      ${toolsHTML}
      <div class="ai-msg-text">${formatAssistantText(text)}</div>
      ${noteHTML}
      <div class="ai-msg-meta">
        <span>${timestamp}</span>
        <button type="button" class="btn-copy-ai" title="Copy answer">📋</button>
      </div>
    </div>
  `;
  const copyBtn = div.querySelector('.btn-copy-ai');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(String(text || '')).then(() => {
        window.showToast?.('Copied to clipboard', 'info');
      }).catch(() => {
        window.showToast?.('Unable to copy automatically', 'warning');
      });
    });
  }
  chatContainer.appendChild(div);
}

/**
 * Append Thinking / Loading Animation
 */
function appendThinkingIndicator(id) {
  const chatContainer = document.getElementById('ai-chat-messages');
  const div = document.createElement('div');
  div.id = id;
  div.className = 'ai-msg-wrapper assistant thinking';
  div.innerHTML = `
    <div class="ai-avatar">🤖</div>
    <div class="ai-msg assistant">
      <div class="ai-typing-indicator">
        <span></span><span></span><span></span>
      </div>
      <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">Analyzing database with Google Gemini...</div>
    </div>
  `;
  chatContainer.appendChild(div);
}

function removeThinkingIndicator(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

/**
 * Render Audit Logs Modal
 */
async function showAuditLogsModal() {
  try {
    const res = await fetch('/api/ai/logs');
    const data = await res.json();
    const logs = data.logs || [];

    const existingModal = document.getElementById('ai-logs-modal');
    if (existingModal) existingModal.remove();

    const modal = document.createElement('div');
    modal.id = 'ai-logs-modal';
    modal.className = 'modal-overlay active';
    modal.innerHTML = `
      <div class="modal-container" style="max-width: 720px;">
        <div class="modal-header">
          <h2 class="modal-title"><span>📜 AI Query Audit Logs (${logs.length})</span></h2>
          <button class="modal-close" onclick="document.getElementById('ai-logs-modal').remove()">&times;</button>
        </div>
        <div class="modal-body" style="padding: 20px;">
          ${logs.length === 0 ? '<p style="color: var(--text-muted); text-align: center; padding: 24px;">No queries logged yet.</p>' : `
            <div style="display: flex; flex-direction: column; gap: 12px;">
              ${logs.map(log => {
                let tools = [];
                try { tools = JSON.parse(log.toolsCalled || '[]'); } catch(e){}
                const tsRaw = String(log.timestamp || '');
                const tsIso = tsRaw && !tsRaw.includes('T') && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/.test(tsRaw)
                  ? tsRaw.replace(' ', 'T') + 'Z'
                  : tsRaw;
                const tsParsed = new Date(tsIso);
                const tsFormatted = isNaN(tsParsed.getTime()) ? tsRaw : tsParsed.toLocaleString();
                return `
                  <div style="background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 12px;">
                    <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted); margin-bottom: 6px;">
                      <span>ID #${escapeHTML(log.id)} • ${escapeHTML(tsFormatted)}</span>
                      <span>${tools.map(t => `<span class="badge badge-confirmed" style="font-size: 10px;">${escapeHTML(t.tool || t)}</span>`).join(' ')}</span>
                    </div>
                    <div style="font-weight: 600; font-size: 13px; color: var(--text-primary); margin-bottom: 4px;">Q: ${escapeHTML(log.question)}</div>
                    <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.4;">A: ${escapeHTML(log.answer)}</div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="document.getElementById('ai-logs-modal').remove()">Close</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
  } catch (err) {
    window.showToast('Failed to load audit logs: ' + err.message, 'danger');
  }
}

function formatAssistantText(text) {
  if (!text) return '';
  let formatted = escapeHTML(text);
  // Highlight currency amounts (₹5,126, etc)
  formatted = formatted.replace(/(₹[\d,]+(?:\.\d+)?)/g, '<strong style="color: var(--primary-accent); font-weight: 700;">$1</strong>');
  // Markdown bold
  formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // Markdown italic
  formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');
  // Convert newlines to <br>
  formatted = formatted.replace(/\n/g, '<br>');
  return formatted;
}
