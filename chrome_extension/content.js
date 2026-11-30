// Content script for InfoShield: right-hand pop-out draggable & resizable panel with emojis and feedback polling

let feedbackSubmittedForCurrentCard = false;

chrome.runtime.onMessage.addListener((message) => {
  if (feedbackSubmittedForCurrentCard) return;

  if (message.action === "SHOW_INFOSHIELD_LOADING") {
    displayLoadingCard(message.text);
  } else if (message.action === "SHOW_INFOSHIELD_VERDICT") {
    displayVerdictCard(message.data);
  } else if (message.action === "SHOW_INFOSHIELD_ERROR") {
    displayErrorCard(message.error);
  }
});

let currentCardState = null;

function createShellCard() {
  const existing = document.getElementById("infoshield-floating-card");
  let savedRect = null;
  if (existing) {
    // Preserve position & size if user already moved/resized during loading -> verdict transition
    const rect = existing.getBoundingClientRect();
    if (existing.dataset.customPositioned === "true") {
      savedRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    existing.remove();
  }

  const card = document.createElement("div");
  card.id = "infoshield-floating-card";

  if (savedRect) {
    card.style.animation = "none";
    card.style.left = `${savedRect.left}px`;
    card.style.top = `${savedRect.top}px`;
    card.style.right = "auto";
    card.style.bottom = "auto";
    card.style.width = `${savedRect.width}px`;
    card.style.height = `${savedRect.height}px`;
    card.dataset.customPositioned = "true";
  }

  card.innerHTML = `
    <div class="infoshield-drag-header" id="infoshield-drag-handle" title="Drag to move anywhere in Chrome">
      <div class="infoshield-header-title">
        <span>🛡️ InfoShield</span>
        <span class="infoshield-drag-hint">Drag · Resize</span>
      </div>
      <button type="button" class="infoshield-close-btn" id="infoshield-close" title="Close InfoShield window" aria-label="Close">✕</button>
    </div>
    <div class="infoshield-card-body" id="infoshield-card-body"></div>
    <div class="infoshield-resize-handle" id="infoshield-resize-handle" title="Drag corner to resize"></div>
  `;

  document.body.appendChild(card);

  // Top-right close button with smooth exit animation
  card.querySelector("#infoshield-close").addEventListener("click", (e) => {
    e.stopPropagation();
    closeCardSmoothly(card);
  });

  enableDrag(card, card.querySelector("#infoshield-drag-handle"));
  enableResize(card, card.querySelector("#infoshield-resize-handle"));
  return card;
}

function closeCardSmoothly(card) {
  if (!card || card.classList.contains("infoshield-closing")) return;
  feedbackSubmittedForCurrentCard = false;
  card.classList.add("infoshield-closing");
  setTimeout(() => card.remove(), 230);
}

function clampToViewport(card) {
  const rect = card.getBoundingClientRect();
  const maxLeft = Math.max(0, window.innerWidth - rect.width);
  const maxTop = Math.max(0, window.innerHeight - rect.height);
  const clampedLeft = Math.min(Math.max(0, rect.left), maxLeft);
  const clampedTop = Math.min(Math.max(0, rect.top), maxTop);
  if (card.dataset.customPositioned === "true") {
    card.style.left = `${clampedLeft}px`;
    card.style.top = `${clampedTop}px`;
  }
}

function enableDrag(card, handle) {
  if (!handle) return;

  handle.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#infoshield-close")) return;
    e.preventDefault();

    const rect = card.getBoundingClientRect();
    card.style.left = `${rect.left}px`;
    card.style.top = `${rect.top}px`;
    card.style.right = "auto";
    card.style.bottom = "auto";
    card.style.animation = "none";
    card.dataset.customPositioned = "true";
    card.classList.add("infoshield-dragging");

    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    function onMove(ev) {
      const maxLeft = Math.max(0, window.innerWidth - card.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - card.offsetHeight);
      const nextLeft = Math.min(Math.max(0, ev.clientX - offsetX), maxLeft);
      const nextTop = Math.min(Math.max(0, ev.clientY - offsetY), maxTop);
      card.style.left = `${nextLeft}px`;
      card.style.top = `${nextTop}px`;
    }

    function onUp() {
      card.classList.remove("infoshield-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  window.addEventListener("resize", () => {
    if (document.body.contains(card)) clampToViewport(card);
  });
}

function enableResize(card, grip) {
  if (!grip) return;

  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();

    const rect = card.getBoundingClientRect();
    card.style.left = `${rect.left}px`;
    card.style.top = `${rect.top}px`;
    card.style.right = "auto";
    card.style.bottom = "auto";
    card.style.animation = "none";
    card.dataset.customPositioned = "true";
    card.classList.add("infoshield-resizing");

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;

    function onMove(ev) {
      const maxW = Math.max(310, window.innerWidth - rect.left - 8);
      const maxH = Math.max(240, window.innerHeight - rect.top - 8);
      const nextW = Math.min(Math.max(310, startW + (ev.clientX - startX)), maxW);
      const nextH = Math.min(Math.max(240, startH + (ev.clientY - startY)), maxH);
      card.style.width = `${nextW}px`;
      card.style.height = `${nextH}px`;
    }

    function onUp() {
      card.classList.remove("infoshield-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

function displayLoadingCard(text) {
  const card = createShellCard();
  const body = card.querySelector("#infoshield-card-body");
  body.innerHTML = `
    <div class="infoshield-loading-box">
      <div class="infoshield-spinner"></div>
      <div class="infoshield-loading-title">🔍 Analyzing Claim Credibility...</div>
      <div class="infoshield-loading-excerpt">"${escapeHtml(text)}"</div>
    </div>
  `;
}

function displayErrorCard(errorMsg) {
  const card = createShellCard();
  const body = card.querySelector("#infoshield-card-body");
  body.innerHTML = `
    <div class="infoshield-error-box">
      ❌ <strong>Connection Error:</strong> ${escapeHtml(errorMsg)}
      <div style="margin-top:6px; font-weight:500; color:#5a6678;">
        Ensure your InfoShield backend is running on <code>http://localhost:8000</code>.
      </div>
    </div>
  `;
}

function displayVerdictCard(data) {
  currentCardState = data;
  const card = createShellCard();
  const body = card.querySelector("#infoshield-card-body");

  const isFake = data.prediction === 1;
  const bannerCls = isFake ? "fake" : "reliable";
  const heroEmoji = isFake ? "👎" : "👍";
  const verdictTitle = isFake ? "🚨 Fake / Disinformation" : "✅ Reliable / Credible";

  const fv = data.fake_votes || 0;
  const rv = data.reliable_votes || 0;
  const totalVotes = fv + rv;
  const isCommunity = data.is_memory_recall && totalVotes > 0;

  let subText = `🎯 ${(data.confidence * 100).toFixed(1)}% Confidence · ${escapeHtml(data.risk_level || "")}`;
  let sourceText = "🤖 ML Classifier + XAI";
  if (isCommunity && data.verdict_source === "majority_user_vote") {
    subText = `🗳️ Community Verdict (${totalVotes} vote${totalVotes !== 1 ? "s" : ""})`;
    sourceText = `👥 Majority Vote: ${fv} Fake vs ${rv} Reliable`;
  } else if (isCommunity && data.verdict_source === "tie_fallback_ml") {
    subText = `⚖️ Community Tie — ML Fallback (${totalVotes} votes)`;
    sourceText = `⚖️ Tied (${fv}–${rv}) · ML decides`;
  } else if (data.is_memory_recall) {
    sourceText = "🧠 Recalled from user_feedback Dataset";
  }

  const relPct = ((data.probabilities?.reliable ?? (isFake ? 0 : 1)) * 100).toFixed(1);
  const fakePct = ((data.probabilities?.fake ?? (isFake ? 1 : 0)) * 100).toFixed(1);

  const tokens = (data.explanation?.all_token_attributions || []).slice(0, 8);
  let tokenHtml = "";
  tokens.forEach((tok) => {
    const cls = tok.category === "fake_signal" ? "fake" : "reliable";
    const arrow = tok.impact > 0 ? "▲" : "▼";
    tokenHtml += `<span class="infoshield-token ${cls}" title="Weight: ${tok.weight} | TF-IDF: ${tok.tfidf}">${escapeHtml(tok.term)} (${arrow} ${tok.abs_impact.toFixed(2)})</span>`;
  });

  body.innerHTML = `
    <div class="infoshield-verdict-banner ${bannerCls}">
      <div class="infoshield-hero-emoji" id="infoshield-hero-emoji" title="Click for reaction!">${heroEmoji}</div>
      <div class="infoshield-verdict-info">
        <div class="infoshield-verdict-title">${verdictTitle}</div>
        <div class="infoshield-verdict-sub">${subText}</div>
        <div class="infoshield-verdict-source">${sourceText}</div>
      </div>
    </div>

    <div class="infoshield-meter-box">
      <div class="infoshield-meter-labels">
        <span class="infoshield-lbl-rel">👍 Reliable: <strong id="is-prob-rel">${relPct}%</strong></span>
        <span class="infoshield-lbl-fake">👎 Fake: <strong id="is-prob-fake">${fakePct}%</strong></span>
      </div>
      <div class="infoshield-meter-track">
        <div class="infoshield-meter-fill-rel" id="is-fill-rel" style="width:${relPct}%"></div>
        <div class="infoshield-meter-fill-fake" id="is-fill-fake" style="width:${fakePct}%"></div>
      </div>
    </div>

    <div id="infoshield-poll-summary-slot"></div>

    <div class="infoshield-rationale" id="infoshield-rationale">
      📝 ${escapeHtml(data.explanation?.rationale || "")}
    </div>

    ${tokenHtml ? `<div class="infoshield-tokens">${tokenHtml}</div>` : ""}

    <div class="infoshield-poll-card" id="infoshield-poll-card">
      <div class="infoshield-poll-title">🗳️ Community Poll — Teach InfoShield</div>
      <div class="infoshield-fb-actions">
        <button type="button" class="infoshield-fb-btn selected" id="infoshield-agree">👍 Correct</button>
        <button type="button" class="infoshield-fb-btn" id="infoshield-dis-real">✅ Real</button>
        <button type="button" class="infoshield-fb-btn" id="infoshield-dis-fake">🚨 Fake</button>
      </div>
      <input
        type="text"
        id="infoshield-fb-note"
        class="infoshield-note-input"
        placeholder="Optional: Proof link, source, or note..."
      />
      <button type="button" class="infoshield-submit-poll-btn" id="infoshield-submit-poll">
        🧠 Vote &amp; Retrain Model
      </button>
      <div class="infoshield-inline-toast" id="infoshield-inline-toast"></div>
    </div>
  `;

  // Render community vote poll bar if votes exist
  renderCommunityPollSummary(body, data);

  // Interactive emoji pop reaction
  const emojiEl = body.querySelector("#infoshield-hero-emoji");
  const toastEl = body.querySelector("#infoshield-inline-toast");
  emojiEl?.addEventListener("click", () => {
    emojiEl.style.animation = "none";
    void emojiEl.offsetWidth;
    emojiEl.style.animation = "infoshield-emoji-pop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)";
    showInlineToast(
      toastEl,
      isFake ? "👎 Flagged as Disinformation / Misleading" : "👍 Verified as Credible / Reliable",
      isFake
    );
  });

  // Feedback Poll Selection State
  let selectedAction = "agree";
  let selectedLabel = data.prediction;

  const agreeBtn = body.querySelector("#infoshield-agree");
  const realBtn = body.querySelector("#infoshield-dis-real");
  const fakeBtn = body.querySelector("#infoshield-dis-fake");
  const noteInput = body.querySelector("#infoshield-fb-note");
  const submitBtn = body.querySelector("#infoshield-submit-poll");
  const pollCard = body.querySelector("#infoshield-poll-card");
  const feedbackOptions = [agreeBtn, realBtn, fakeBtn, noteInput];
  let feedbackSubmissionPending = false;

  function selectBtn(btn, action, label) {
    [agreeBtn, realBtn, fakeBtn].forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    selectedAction = action;
    selectedLabel = label;
  }

  agreeBtn.addEventListener("click", () => selectBtn(agreeBtn, "agree", data.prediction));
  realBtn.addEventListener("click", () => selectBtn(realBtn, "disagree", 0));
  fakeBtn.addEventListener("click", () => selectBtn(fakeBtn, "disagree", 1));

  submitBtn.addEventListener("click", () => {
    if (feedbackSubmissionPending || feedbackSubmittedForCurrentCard) return;

    feedbackSubmissionPending = true;
    feedbackOptions.forEach((control) => { control.disabled = true; });
    submitBtn.disabled = true;
    submitBtn.textContent = "⏳ Saving Vote & Retraining...";

    chrome.runtime.sendMessage(
      {
        action: "SUBMIT_INFOSHIELD_FEEDBACK",
        payload: {
          text: currentCardState.text,
          query_id: currentCardState.query_id || null,
          user_label: selectedLabel,
          user_action: selectedAction,
          source_note: noteInput.value.trim() || "Submitted from Chrome Extension Poll"
        }
      },
      (res) => {
        feedbackSubmissionPending = false;

        if (!res || !res.ok) {
          feedbackOptions.forEach((control) => { control.disabled = false; });
          submitBtn.disabled = false;
          submitBtn.textContent = "🧠 Vote & Retrain Model";
          showInlineToast(toastEl, `❌ ${res?.error || "Failed to reach InfoShield backend."}`, true);
          return;
        }

        feedbackSubmittedForCurrentCard = true;
        const result = res.data;
        const newFv = result.fake_votes || 0;
        const newRv = result.reliable_votes || 0;
        const newRelPct = ((result.probabilities?.reliable ?? 0) * 100).toFixed(1);
        const newFakePct = ((result.probabilities?.fake ?? 0) * 100).toFixed(1);

        body.querySelector("#is-prob-rel").textContent = `${newRelPct}%`;
        body.querySelector("#is-prob-fake").textContent = `${newFakePct}%`;
        body.querySelector("#is-fill-rel").style.width = `${newRelPct}%`;
        body.querySelector("#is-fill-fake").style.width = `${newFakePct}%`;

        renderCommunityPollSummary(body, {
          is_memory_recall: true,
          fake_votes: newFv,
          reliable_votes: newRv,
          verdict_source: result.verdict_source || "majority_user_vote"
        });

        pollCard.classList.remove("saved");
        void pollCard.offsetWidth;
        pollCard.classList.add("saved");
        submitBtn.textContent = "Feedback submitted — close to check another claim";

        const mvText = result.majority_verdict || result.remembered_verdict;
        showInlineToast(
          toastEl,
          `✅ Vote saved & model retrained! Poll: 👎${newFv} vs 👍${newRv} → ${mvText}`,
          false
        );
      }
    );
  });
}

function renderCommunityPollSummary(root, data) {
  const slot = root.querySelector("#infoshield-poll-summary-slot");
  if (!slot) return;

  const fv = data.fake_votes || 0;
  const rv = data.reliable_votes || 0;
  const total = fv + rv;
  if (!data.is_memory_recall || total === 0) {
    slot.innerHTML = "";
    return;
  }

  const fakePct = Math.round((fv / total) * 100);
  const relPct = Math.round((rv / total) * 100);
  const badgeText =
    data.verdict_source === "tie_fallback_ml"
      ? `⚖️ Tied ${fv}–${rv}`
      : `👥 Majority (${fv > rv ? "Fake" : "Reliable"})`;

  slot.innerHTML = `
    <div class="infoshield-poll-summary">
      <div class="infoshield-poll-head">
        <span>🗳️ Community Poll (${total} vote${total !== 1 ? "s" : ""})</span>
        <span class="infoshield-poll-badge">${badgeText}</span>
      </div>
      <div class="infoshield-poll-row">
        <div class="infoshield-poll-row-lbl" style="color:#c83e3b;">👎 Fake — ${fv} (${fakePct}%)</div>
        <div class="infoshield-poll-bar-bg">
          <div class="infoshield-poll-bar-fill fake" style="width:${fakePct}%"></div>
        </div>
      </div>
      <div class="infoshield-poll-row">
        <div class="infoshield-poll-row-lbl" style="color:#0d7a5f;">👍 Reliable — ${rv} (${relPct}%)</div>
        <div class="infoshield-poll-bar-bg">
          <div class="infoshield-poll-bar-fill reliable" style="width:${relPct}%"></div>
        </div>
      </div>
    </div>
  `;
}

function showInlineToast(el, message, isError) {
  if (!el) return;
  el.textContent = message;
  el.className = `infoshield-inline-toast${isError ? " error" : ""}`;
  el.style.display = "block";
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
