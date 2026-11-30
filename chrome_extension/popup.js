const API_BASE = "https://infosheild.onrender.com";

document.getElementById("popup-scan-btn").addEventListener("click", async () => {
  const text = document.getElementById("popup-input").value.trim();
  const resBox = document.getElementById("res-box");
  const scanBtn = document.getElementById("popup-scan-btn");

  if (!text) return;

  scanBtn.disabled = true;
  scanBtn.textContent = "⏳ Analyzing...";
  resBox.style.display = "block";
  resBox.innerHTML = `<div class="rationale-box">🔍 Scanning statement against InfoShield model &amp; community memory...</div>`;

  try {
    const res = await fetch(`${API_BASE}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });

    if (!res.ok) throw new Error("Backend server unreachable.");

    const data = await res.json();
    renderPopupResult(resBox, data);
  } catch (err) {
    resBox.innerHTML = `<div class="verdict-card fake">❌ Error: Ensure InfoShield server is running on http://localhost:8000</div>`;
  } finally {
    scanBtn.disabled = false;
    scanBtn.textContent = "🔍 Analyze & Explain";
  }
});

function renderPopupResult(resBox, data) {
  const isFake = data.prediction === 1;
  const cls = isFake ? "fake" : "reliable";
  const emoji = isFake ? "👎" : "👍";
  const title = isFake ? "🚨 Fake / Disinformation" : "✅ Reliable / Credible";
  const relPct = ((data.probabilities?.reliable ?? (isFake ? 0 : 1)) * 100).toFixed(1);
  const fakePct = ((data.probabilities?.fake ?? (isFake ? 1 : 0)) * 100).toFixed(1);
  const fv = data.fake_votes || 0;
  const rv = data.reliable_votes || 0;
  const totalVotes = fv + rv;

  const metaLine =
    data.is_memory_recall && totalVotes > 0
      ? `🗳️ Community Poll: 👎${fv} Fake vs 👍${rv} Reliable`
      : `🎯 ${(data.confidence * 100).toFixed(1)}% Confidence · ${escapeHtml(data.risk_level || "")}`;

  resBox.innerHTML = `
    <div class="verdict-card ${cls}">
      <div class="verdict-emoji">${emoji}</div>
      <div>
        <strong>${title}</strong>
        <div class="verdict-meta">${metaLine}</div>
      </div>
    </div>

    <div class="meter-box">
      <div class="meter-labels">
        <span style="color:#0d7a5f;">👍 Reliable: <strong id="p-rel">${relPct}%</strong></span>
        <span style="color:#c83e3b;">👎 Fake: <strong id="p-fake">${fakePct}%</strong></span>
      </div>
      <div class="meter-track">
        <div class="meter-rel" id="p-fill-rel" style="width:${relPct}%"></div>
        <div class="meter-fake" id="p-fill-fake" style="width:${fakePct}%"></div>
      </div>
    </div>

    <div class="rationale-box">📝 ${escapeHtml(data.explanation?.rationale || "")}</div>

    <div class="poll-box">
      <div class="poll-title">🗳️ Community Poll — Teach Model</div>
      <div class="poll-btns">
        <button type="button" class="poll-opt selected" id="p-agree">👍 Correct</button>
        <button type="button" class="poll-opt" id="p-real">✅ Real</button>
        <button type="button" class="poll-opt" id="p-is-fake">🚨 Fake</button>
      </div>
      <input type="text" class="poll-note" id="p-note" placeholder="Optional: Proof link or note..." />
      <button type="button" class="poll-submit" id="p-submit">🧠 Vote &amp; Retrain Model</button>
      <div class="poll-status" id="p-status"></div>
    </div>
  `;

  let selectedAction = "agree";
  let selectedLabel = data.prediction;

  const agreeBtn = resBox.querySelector("#p-agree");
  const realBtn = resBox.querySelector("#p-real");
  const fakeBtn = resBox.querySelector("#p-is-fake");
  const submitBtn = resBox.querySelector("#p-submit");
  const statusEl = resBox.querySelector("#p-status");

  function setChoice(btn, action, label) {
    [agreeBtn, realBtn, fakeBtn].forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    selectedAction = action;
    selectedLabel = label;
  }

  agreeBtn.addEventListener("click", () => setChoice(agreeBtn, "agree", data.prediction));
  realBtn.addEventListener("click", () => setChoice(realBtn, "disagree", 0));
  fakeBtn.addEventListener("click", () => setChoice(fakeBtn, "disagree", 1));

  submitBtn.addEventListener("click", async () => {
    submitBtn.disabled = true;
    submitBtn.textContent = "⏳ Saving Vote & Retraining...";
    try {
      const resp = await fetch(`${API_BASE}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: data.text,
          query_id: data.query_id || null,
          user_label: selectedLabel,
          user_action: selectedAction,
          source_note: resBox.querySelector("#p-note").value.trim() || "Submitted from Chrome Popup Poll"
        })
      });
      if (!resp.ok) throw new Error(await resp.text());
      const result = await resp.json();

      const newRel = ((result.probabilities?.reliable ?? 0) * 100).toFixed(1);
      const newFake = ((result.probabilities?.fake ?? 0) * 100).toFixed(1);
      resBox.querySelector("#p-rel").textContent = `${newRel}%`;
      resBox.querySelector("#p-fake").textContent = `${newFake}%`;
      resBox.querySelector("#p-fill-rel").style.width = `${newRel}%`;
      resBox.querySelector("#p-fill-fake").style.width = `${newFake}%`;

      statusEl.style.color = "#0d7a5f";
      statusEl.textContent = `✅ Vote saved! Poll: 👎${result.fake_votes} vs 👍${result.reliable_votes} → ${result.majority_verdict}`;
    } catch (err) {
      statusEl.style.color = "#c83e3b";
      statusEl.textContent = `❌ Failed to save feedback: ${err.message}`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "🧠 Vote & Retrain Model";
    }
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
