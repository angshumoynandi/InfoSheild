/**
 * InfoShield Client Application
 * Interactive UI/UX layer: animated radial credibility gauge, scanning sweep,
 * dual XAI views (Token Drivers + Inline Highlighted Text), interactive presets,
 * Red-Teaming search & filtering, animated KPIs, and Chrome Extension live preview.
 */

document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initTabs();
    initDualInputs();
    initSamplePresets();
    initXaiViewToggle();
    initExtensionPreview();
    loadStats();
    loadRedTeamCategories();
    setupPredictionHandler();
    setupFeedbackHandler();
    setupFeedbackSearch();
});

// Active state
let currentPredictionState = null;
let allRedTeamCategories = [];
let activeCategory = null;
let cachedFeedbackDataset = [];
let scanMessageTimer = null;
let feedbackSubmittedForCurrentPrediction = localStorage.getItem('infoshield_feedback_locked') === 'true';
let feedbackSubmissionPending = false;

/* ----------------- 1. Theme Management (Daylight / Dusk Slate) ----------------- */
function initTheme() {
    const themeBtn = document.getElementById('theme-toggle-btn');
    const themeIcon = document.getElementById('theme-icon');
    const themeText = document.getElementById('theme-text');

    const savedTheme = localStorage.getItem('infoshield_theme') || 'light';
    applyTheme(savedTheme);

    themeBtn.addEventListener('click', () => {
        const isDark = document.documentElement.classList.contains('dark-theme');
        const newTheme = isDark ? 'light' : 'dark';
        applyTheme(newTheme);
        localStorage.setItem('infoshield_theme', newTheme);
    });

    function applyTheme(theme) {
        if (theme === 'dark') {
            document.documentElement.classList.add('dark-theme');
            themeIcon.textContent = '☀️';
            if (themeText) themeText.textContent = 'Light Mode';
        } else {
            document.documentElement.classList.remove('dark-theme');
            themeIcon.textContent = '🌙';
            if (themeText) themeText.textContent = 'Dusk Mode';
        }
    }
}

/* ----------------- 2. Tab Navigation ----------------- */
function initTabs() {
    const tabButtons = document.querySelectorAll('.nav-item-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');

            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            btn.classList.add('active');
            const targetContent = document.getElementById(targetTab);
            if (targetContent) targetContent.classList.add('active');

            if (targetTab === 'stats-tab') {
                loadStats(true);
                loadHistoryAndFeedbacks();
            }
        });
    });
}

/* ----------------- 3. Dual Inputs (Headline + Article Body) ----------------- */
function initDualInputs() {
    const headlineInput = document.getElementById('headline-input');
    const articleInput = document.getElementById('article-input');
    const charCounter = document.getElementById('char-counter');
    const modeBadge = document.getElementById('input-mode-badge');
    const clearBtn = document.getElementById('clear-btn');
    if (feedbackSubmittedForCurrentPrediction) {
        headlineInput.disabled = true;
        articleInput.disabled = true;
        document.getElementById('analyze-btn').disabled = true;
    }

    function updateCountersAndMode() {
        const hText = headlineInput.value.trim();
        const aText = articleInput.value.trim();
        const combined = `${hText} ${aText}`.trim();
        const totalChars = headlineInput.value.length + articleInput.value.length;
        const wordCount = combined ? combined.split(/\s+/).length : 0;

        charCounter.textContent = `${wordCount} words · ${totalChars} chars`;

        if (hText && aText) {
            modeBadge.textContent = 'Headline + Article Ready';
            modeBadge.style.color = 'var(--primary)';
        } else if (hText) {
            modeBadge.textContent = 'Headline Only';
            modeBadge.style.color = 'var(--accent-blue)';
        } else if (aText) {
            modeBadge.textContent = 'Article Body Only';
            modeBadge.style.color = 'var(--accent-blue)';
        } else {
            modeBadge.textContent = 'Dual-Input Scanner';
            modeBadge.style.color = 'var(--primary)';
        }
    }

    headlineInput.addEventListener('input', () => {
        clearPresetHighlights();
        updateCountersAndMode();
    });
    articleInput.addEventListener('input', () => {
        clearPresetHighlights();
        updateCountersAndMode();
    });

    [headlineInput, articleInput].forEach(inp => {
        inp.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                document.getElementById('analyze-btn').click();
            }
        });
    });

    clearBtn.addEventListener('click', () => {
        if (feedbackSubmissionPending) return;

        currentPredictionState = null;
        feedbackSubmittedForCurrentPrediction = false;
        localStorage.removeItem('infoshield_feedback_locked');
        headlineInput.value = '';
        articleInput.value = '';
        headlineInput.disabled = false;
        articleInput.disabled = false;
        document.getElementById('analyze-btn').disabled = false;
        clearPresetHighlights();
        updateCountersAndMode();
        closeSlidingDrawer();
        headlineInput.focus();
    });
}

function clearPresetHighlights() {
    document.querySelectorAll('.chip-btn[data-preset]').forEach(c => c.classList.remove('active-preset'));
}

/* ----------------- 4. Sample Presets ----------------- */
const SAMPLE_PRESETS = {
    conspiracy: {
        headline: "Big Pharma Conceals Natural Cancer Cure to Protect Multi-Billion Dollar Profits",
        article: "Whistleblower doctors expose how big pharmaceutical corporations secretly concealed a 100 percent natural herbal cure for cancer to protect billions in chemotherapy revenues."
    },
    official: {
        headline: "Bureau of Labor Statistics Releases Comprehensive December Employment Situation Report",
        article: "Total nonfarm payroll employment increased by 216,000 in December, and the unemployment rate was unchanged at 3.7 percent, the U.S. Bureau of Labor Statistics reported."
    },
    weather: {
        headline: "Secret Military Base Weaponizing 5G Frequencies to Induce Severe Earthquakes and Hurricanes",
        article: "Whistleblower transmissions report that secret military antennas are generating artificial hurricanes and earthquakes using 5G frequencies to manipulate global food supplies."
    },
    space: {
        headline: "NASA's James Webb Space Telescope Delivers Deepest Infrared Image of Distant Early Universe",
        article: "NASA's James Webb Space Telescope has produced the deepest and sharpest infrared image of the distant universe to date, capturing thousands of galaxies formed billions of years ago."
    },
    politics: {
        headline: "Local Taxes Skyrocket to Unprecedented Historic Highs Under Incumbent Administration",
        article: "During my opponent's term in office, local taxes surged by unprecedented historic levels, leaving millions of hardworking families completely bankrupt and destitute."
    }
};

function initSamplePresets() {
    const chips = document.querySelectorAll('.chip-btn[data-preset]');
    chips.forEach(chip => {
        chip.addEventListener('click', () => {
            const key = chip.getAttribute('data-preset');
            const data = SAMPLE_PRESETS[key];
            if (data) {
                document.getElementById('headline-input').value = data.headline;
                document.getElementById('article-input').value = data.article;
                document.getElementById('headline-input').dispatchEvent(new Event('input'));
                clearPresetHighlights();
                chip.classList.add('active-preset');
                document.getElementById('analyze-btn').click();
            }
        });
    });
}

/* ----------------- 5. XAI View Toggle (Token Drivers vs Highlighted Text) ----------------- */
function initXaiViewToggle() {
    const buttons = document.querySelectorAll('.xai-toggle-btn');
    const cloud = document.getElementById('token-cloud');
    const inlineBox = document.getElementById('inline-highlight-box');

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            buttons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const mode = btn.getAttribute('data-xai-view');
            if (mode === 'inline') {
                cloud.style.display = 'none';
                inlineBox.style.display = 'block';
            } else {
                cloud.style.display = 'flex';
                inlineBox.style.display = 'none';
            }
        });
    });
}

/* ----------------- 6. Synchronized Split Prediction & Sliding Results ----------------- */
function setupPredictionHandler() {
    const analyzeBtn = document.getElementById('analyze-btn');
    const closeDrawerBtn = document.getElementById('close-drawer-btn');
    const emojiElement = document.getElementById('verdict-emoji');

    analyzeBtn.addEventListener('click', triggerAnalysis);
    closeDrawerBtn.addEventListener('click', closeSlidingDrawer);

    if (emojiElement) {
        const triggerReaction = () => {
            emojiElement.classList.remove('burst');
            emojiElement.style.animation = 'none';
            void emojiElement.offsetWidth;
            emojiElement.style.animation = 'emojiPop 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
            emojiElement.classList.add('burst');
            const isFake = currentPredictionState && currentPredictionState.prediction === 1;
            showToast(
                isFake ? 'Classified as Disinformation / False News' : 'Verified as Reliable / Credible News',
                isFake ? 'danger' : 'success'
            );
        };
        emojiElement.addEventListener('click', triggerReaction);
        emojiElement.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                triggerReaction();
            }
        });
    }

    async function triggerAnalysis() {
        const headline = document.getElementById('headline-input').value.trim();
        const article = document.getElementById('article-input').value.trim();

        if (!headline && !article) {
            showToast('Please enter a headline, an article body, or both.', 'warning');
            return;
        }

        analyzeBtn.disabled = true;
        analyzeBtn.innerHTML = '<span class="pulse-dot"></span> Analyzing &amp; Explaining...';
        startScanAnimation();

        try {
            const response = await fetch('/api/predict', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ headline, article })
            });

            if (!response.ok) {
                throw new Error(await response.text());
            }

            const data = await response.json();
            currentPredictionState = data;
            renderSlidingResults(data);
            showToast('Analysis complete — XAI report ready.', 'success');
        } catch (err) {
            console.error(err);
            showToast(`Analysis Error: ${err.message}`, 'danger');
        } finally {
            stopScanAnimation();
            analyzeBtn.disabled = false;
            analyzeBtn.innerHTML = `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
                </svg>
                <span>Analyze Authenticity &amp; Explain</span>
            `;
        }
    }
}

function startScanAnimation() {
    const card = document.getElementById('scanner-card');
    const statusText = document.getElementById('scan-status-text');
    if (!card) return;

    const phases = [
        'Checking feedback memory...',
        'Extracting TF-IDF n-grams...',
        'Computing token attributions...'
    ];
    let idx = 0;
    if (statusText) statusText.textContent = phases[0];
    clearInterval(scanMessageTimer);
    scanMessageTimer = setInterval(() => {
        idx = (idx + 1) % phases.length;
        if (statusText) statusText.textContent = phases[idx];
    }, 550);

    card.classList.add('is-scanning');
}

function stopScanAnimation() {
    clearInterval(scanMessageTimer);
    const card = document.getElementById('scanner-card');
    if (card) card.classList.remove('is-scanning');
}

function animateConfidenceGauge(targetPct) {
    const circle = document.getElementById('gauge-progress');
    const numEl = document.getElementById('gauge-pct-num');
    if (!circle || !numEl) return;

    const circumference = 2 * Math.PI * 34; // ~213.6
    circle.style.strokeDasharray = `${circumference}`;
    circle.style.strokeDashoffset = `${circumference}`;

    requestAnimationFrame(() => {
        const offset = circumference - (Math.min(Math.max(targetPct, 0), 100) / 100) * circumference;
        circle.style.strokeDashoffset = `${offset}`;
    });

    const duration = 700;
    const startTime = performance.now();
    function tick(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = (targetPct * eased).toFixed(0);
        numEl.textContent = `${current}%`;
        if (progress < 1) requestAnimationFrame(tick);
        else numEl.textContent = `${targetPct.toFixed(0)}%`;
    }
    requestAnimationFrame(tick);
}

function renderSlidingResults(data) {
    const stage = document.getElementById('scanner-stage');
    const wrapper = document.getElementById('scanner-viewport-wrapper');

    // Re-trigger staggered animations cleanly on subsequent predictions
    stage.classList.remove('analyzing');
    void stage.offsetWidth;
    stage.classList.add('analyzing');
    if (wrapper) wrapper.classList.add('is-split');

    const isFake = data.prediction === 1;
    const banner = document.getElementById('verdict-banner');
    banner.className = `verdict-banner stagger-item ${isFake ? 'fake' : 'reliable'}`;

    const emoji = document.getElementById('verdict-emoji');
    emoji.textContent = isFake ? '👎' : '👍';
    emoji.title = isFake ? 'False / Misleading — Click for reaction' : 'Reliable / Credible — Click for reaction';
    emoji.classList.remove('burst');
    emoji.style.animation = 'none';
    void emoji.offsetWidth;
    emoji.style.animation = 'emojiPop 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)';

    const label = document.getElementById('verdict-label');
    label.textContent = isFake ? 'Fake / Disinformation' : 'Reliable / Credible News';

    const confBadge = document.getElementById('verdict-confidence-badge');
    const totalVotes = (data.fake_votes || 0) + (data.reliable_votes || 0);
    const isCommunity = data.is_memory_recall && totalVotes > 0;

    if (isCommunity && data.verdict_source === 'majority_user_vote') {
        confBadge.textContent = `Community Verdict (${totalVotes} vote${totalVotes !== 1 ? 's' : ''})`;
        confBadge.style.background = isFake ? 'var(--danger-light)' : 'var(--success-light)';
        confBadge.style.color = isFake ? 'var(--danger)' : 'var(--success)';
        confBadge.style.border = `1.5px solid ${isFake ? 'var(--danger)' : 'var(--success)'}`;
        confBadge.style.borderRadius = '8px';
        confBadge.style.padding = '3px 10px';
    } else if (isCommunity && data.verdict_source === 'tie_fallback_ml') {
        confBadge.textContent = `Community Tie — ML Fallback (${totalVotes} vote${totalVotes !== 1 ? 's' : ''})`;
        confBadge.style.background = 'var(--warning-light)';
        confBadge.style.color = 'var(--warning)';
        confBadge.style.border = '1.5px solid var(--warning-border)';
        confBadge.style.borderRadius = '8px';
        confBadge.style.padding = '3px 10px';
    } else {
        confBadge.textContent = `${(data.confidence * 100).toFixed(1)}% Confidence · ${data.risk_level}`;
        confBadge.removeAttribute('style');
    }

    // Animate radial gauge
    animateConfidenceGauge((data.confidence || 0) * 100);

    const scopeBadge = document.getElementById('verdict-scope-badge');
    let scopeText = '';
    if (isCommunity && data.verdict_source === 'majority_user_vote') {
        scopeText = `Majority Vote: ${data.fake_votes || 0} Fake vs ${data.reliable_votes || 0} Reliable`;
        scopeBadge.style.color = 'var(--primary)';
        scopeBadge.style.fontWeight = '700';
    } else if (isCommunity && data.verdict_source === 'tie_fallback_ml') {
        scopeText = `Tied (${data.fake_votes || 0}–${data.reliable_votes || 0}) — ML model decides`;
        scopeBadge.style.color = 'var(--warning)';
        scopeBadge.style.fontWeight = '700';
    } else if (data.is_memory_recall) {
        scopeText = 'Recalled from user_feedback Dataset';
        scopeBadge.style.color = 'var(--primary)';
        scopeBadge.style.fontWeight = '700';
    } else if (data.input_type === 'both') {
        scopeText = 'Evaluated: Headline + Article Body Combined';
        scopeBadge.removeAttribute('style');
    } else if (data.input_type === 'headline_only') {
        scopeText = 'Evaluated: Headline Only';
        scopeBadge.removeAttribute('style');
    } else {
        scopeText = 'Evaluated: Article Body Only';
        scopeBadge.removeAttribute('style');
    }
    scopeBadge.textContent = scopeText;

    renderCommunityVoteBar(data);

    // Probability Meters
    const relPct = (data.probabilities.reliable * 100).toFixed(1);
    const fakePct = (data.probabilities.fake * 100).toFixed(1);
    document.getElementById('prob-rel-val').textContent = `${relPct}%`;
    document.getElementById('prob-fake-val').textContent = `${fakePct}%`;

    const fillRel = document.getElementById('meter-fill-reliable');
    const fillFake = document.getElementById('meter-fill-fake');
    fillRel.style.width = '0%';
    fillFake.style.width = '0%';
    requestAnimationFrame(() => {
        fillRel.style.width = `${relPct}%`;
        fillFake.style.width = `${fakePct}%`;
    });

    // Rationale
    document.getElementById('rationale-text').textContent = data.explanation.rationale;

    // XAI Token Cloud + Inline Highlighted Text
    const tokens = data.explanation.all_token_attributions || [];
    renderTokenCloud(tokens);
    renderInlineHighlightedText(data.headline, data.article, data.text, tokens);

    resetFeedbackDrawer(data);
}

function renderTokenCloud(tokens) {
    const tokenCloud = document.getElementById('token-cloud');
    const inspector = document.getElementById('token-inspector-bar');
    tokenCloud.innerHTML = '';

    if (inspector) {
        inspector.innerHTML = '<span>Hover or click any token signal to inspect its linear weight and TF-IDF score.</span>';
    }

    if (tokens.length === 0) {
        tokenCloud.innerHTML = '<span style="font-size:12.5px; color:var(--text-muted);">No dominant lexical tokens; classified by baseline linguistic pattern.</span>';
        return;
    }

    tokens.forEach((tok, idx) => {
        const pill = document.createElement('span');
        pill.className = `token-pill ${tok.category === 'fake_signal' ? 'fake' : 'reliable'}`;
        pill.style.animationDelay = `${Math.min(idx * 28, 350)}ms`;
        const polaritySymbol = tok.impact > 0 ? '▲ Fake' : '▼ Real';
        pill.innerHTML = `<strong>${escapeHtml(tok.term)}</strong> <span>(${polaritySymbol} ${tok.abs_impact.toFixed(3)})</span>`;
        pill.title = `Weight: ${tok.weight} | TF-IDF: ${tok.tfidf}`;

        const inspectToken = () => {
            document.querySelectorAll('.token-pill.selected-token').forEach(p => p.classList.remove('selected-token'));
            pill.classList.add('selected-token');
            if (inspector) {
                const dir = tok.category === 'fake_signal' ? 'Pushes toward Fake' : 'Pushes toward Reliable';
                inspector.innerHTML = `
                    <span>Token: <code>"${escapeHtml(tok.term)}"</code> · ${dir}</span>
                    <span>Weight: <code>${tok.weight}</code> · TF-IDF: <code>${tok.tfidf}</code></span>
                `;
            }
            highlightMatchingInlineToken(tok.term);
        };

        pill.addEventListener('mouseenter', inspectToken);
        pill.addEventListener('click', inspectToken);
        tokenCloud.appendChild(pill);
    });
}

function renderInlineHighlightedText(headline, article, fallbackText, tokens) {
    const box = document.getElementById('inline-highlight-box');
    if (!box) return;

    const fullText = [headline, article].filter(Boolean).join(' — ') || fallbackText || '';
    if (!fullText) {
        box.innerHTML = '<span style="color:var(--text-muted)">No text available to highlight.</span>';
        return;
    }

    if (!tokens || tokens.length === 0) {
        box.textContent = fullText;
        return;
    }

    // Map lowercase token terms (prefer longer n-grams first)
    const tokenMap = new Map();
    tokens.forEach(t => {
        if (t.term) tokenMap.set(t.term.toLowerCase(), t);
    });

    const sortedTerms = Array.from(tokenMap.keys()).sort((a, b) => b.length - a.length);
    const escapedTerms = sortedTerms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (escapedTerms.length === 0) {
        box.textContent = fullText;
        return;
    }

    const regex = new RegExp(`\\b(${escapedTerms.join('|')})\\b`, 'gi');
    let html = '';
    let lastIdx = 0;

    for (const match of fullText.matchAll(regex)) {
        const idx = match.index;
        if (idx > lastIdx) {
            html += escapeHtml(fullText.slice(lastIdx, idx));
        }
        const matchedText = match[0];
        const info = tokenMap.get(matchedText.toLowerCase());
        const cls = info && info.category === 'fake_signal' ? 'fake' : 'reliable';
        const tip = info ? `Weight: ${info.weight} | TF-IDF: ${info.tfidf}` : '';
        html += `<span class="hl-token ${cls}" data-term="${escapeHtml(matchedText.toLowerCase())}" title="${escapeHtml(tip)}">${escapeHtml(matchedText)}</span>`;
        lastIdx = idx + matchedText.length;
    }

    if (lastIdx < fullText.length) {
        html += escapeHtml(fullText.slice(lastIdx));
    }
    box.innerHTML = html;

    box.querySelectorAll('.hl-token').forEach(span => {
        span.addEventListener('mouseenter', () => {
            const term = span.getAttribute('data-term');
            const tok = tokenMap.get(term);
            const inspector = document.getElementById('token-inspector-bar');
            if (tok && inspector) {
                const dir = tok.category === 'fake_signal' ? 'Pushes toward Fake' : 'Pushes toward Reliable';
                inspector.innerHTML = `
                    <span>Token: <code>"${escapeHtml(tok.term)}"</code> · ${dir}</span>
                    <span>Weight: <code>${tok.weight}</code> · TF-IDF: <code>${tok.tfidf}</code></span>
                `;
            }
        });
    });
}

function highlightMatchingInlineToken(term) {
    const normalized = (term || '').toLowerCase();
    document.querySelectorAll('.hl-token').forEach(span => {
        span.classList.toggle('pulse-match', span.getAttribute('data-term') === normalized);
    });
}

function closeSlidingDrawer() {
    const stage = document.getElementById('scanner-stage');
    const wrapper = document.getElementById('scanner-viewport-wrapper');
    stage.classList.remove('analyzing');
    if (wrapper) wrapper.classList.remove('is-split');
}

/* ----------------- Community Vote Bar Renderer ----------------- */
function renderCommunityVoteBar(data) {
    const existing = document.getElementById('community-vote-bar');
    if (existing) existing.remove();

    const fv = data.fake_votes || 0;
    const rv = data.reliable_votes || 0;
    const total = fv + rv;
    const isCommunity = data.is_memory_recall && total > 0;
    if (!isCommunity) return;

    const fakePct = total > 0 ? Math.round((fv / total) * 100) : 0;
    const reliPct = total > 0 ? Math.round((rv / total) * 100) : 0;

    let sourceBadge = '';
    if (data.verdict_source === 'majority_user_vote') {
        const winner = fv > rv ? 'Fake' : 'Reliable';
        sourceBadge = `<span class="vote-source-badge majority">Majority Vote (${fv}–${rv}) → ${winner}</span>`;
    } else if (data.verdict_source === 'tie_fallback_ml') {
        sourceBadge = `<span class="vote-source-badge tie">Tied ${fv}–${rv} · ML Model Decides</span>`;
    }

    const bar = document.createElement('div');
    bar.id = 'community-vote-bar';
    bar.className = 'community-vote-bar';
    bar.innerHTML = `
        <div class="cvb-header">
            <strong>Real-World Community Feedback</strong> — ${total} user vote${total !== 1 ? 's' : ''} recorded
            ${sourceBadge}
        </div>
        <div class="cvb-tracks">
            <div class="cvb-track">
                <span class="cvb-label fake-label">Fake — ${fv} vote${fv !== 1 ? 's' : ''} (${fakePct}%)</span>
                <div class="cvb-bar-bg">
                    <div class="cvb-bar-fill fake-fill" style="width:${fakePct}%"></div>
                </div>
            </div>
            <div class="cvb-track">
                <span class="cvb-label reliable-label">Reliable — ${rv} vote${rv !== 1 ? 's' : ''} (${reliPct}%)</span>
                <div class="cvb-bar-bg">
                    <div class="cvb-bar-fill reliable-fill" style="width:${reliPct}%"></div>
                </div>
            </div>
        </div>
    `;

    const rationale = document.getElementById('rationale-text');
    if (rationale && rationale.parentNode) {
        rationale.parentNode.insertBefore(bar, rationale);
    }
}

/* ----------------- 7. Human-in-the-Loop Feedback & Dataset Memory ----------------- */
let selectedUserLabel = null;
let selectedUserAction = 'agree';

function resetFeedbackDrawer(data) {
    const agreeBtn = document.getElementById('fb-agree-btn');
    const disRealBtn = document.getElementById('fb-disagree-real-btn');
    const disFakeBtn = document.getElementById('fb-disagree-fake-btn');
    const notesInput = document.getElementById('fb-notes');
    const fbCard = document.getElementById('feedback-card');

    feedbackSubmittedForCurrentPrediction = false;
    feedbackSubmissionPending = false;
    setFeedbackControlsDisabled(false);
    document.getElementById('clear-btn').disabled = false;
    notesInput.value = '';
    if (fbCard) fbCard.classList.remove('saved-pulse');
    [agreeBtn, disRealBtn, disFakeBtn].forEach(b => b.classList.remove('selected'));

    agreeBtn.classList.add('selected');
    selectedUserAction = 'agree';
    selectedUserLabel = data.prediction;
}

function setFeedbackControlsDisabled(disabled) {
    ['fb-agree-btn', 'fb-disagree-real-btn', 'fb-disagree-fake-btn', 'fb-notes', 'fb-submit-btn']
        .forEach(id => {
            const control = document.getElementById(id);
            if (control) control.disabled = disabled;
        });
}

function setupFeedbackHandler() {
    const agreeBtn = document.getElementById('fb-agree-btn');
    const disRealBtn = document.getElementById('fb-disagree-real-btn');
    const disFakeBtn = document.getElementById('fb-disagree-fake-btn');
    const submitBtn = document.getElementById('fb-submit-btn');
    const notesInput = document.getElementById('fb-notes');
    const fbCard = document.getElementById('feedback-card');

    agreeBtn.addEventListener('click', () => {
        if (feedbackSubmissionPending || feedbackSubmittedForCurrentPrediction) return;
        selectFeedbackOption(agreeBtn, 'agree', currentPredictionState.prediction);
    });

    disRealBtn.addEventListener('click', () => {
        if (feedbackSubmissionPending || feedbackSubmittedForCurrentPrediction) return;
        selectFeedbackOption(disRealBtn, 'disagree', 0);
    });

    disFakeBtn.addEventListener('click', () => {
        if (feedbackSubmissionPending || feedbackSubmittedForCurrentPrediction) return;
        selectFeedbackOption(disFakeBtn, 'disagree', 1);
    });

    function selectFeedbackOption(btn, action, label) {
        [agreeBtn, disRealBtn, disFakeBtn].forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedUserAction = action;
        selectedUserLabel = label;
    }

    submitBtn.addEventListener('click', async () => {
        if (!currentPredictionState || feedbackSubmissionPending || feedbackSubmittedForCurrentPrediction) return;

        feedbackSubmissionPending = true;
        setFeedbackControlsDisabled(true);
        document.getElementById('headline-input').disabled = true;
        document.getElementById('article-input').disabled = true;
        document.getElementById('analyze-btn').disabled = true;
        document.getElementById('clear-btn').disabled = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating Localhost Dataset & Memory...';

        try {
            const payload = {
                headline: currentPredictionState.headline || '',
                article: currentPredictionState.article || '',
                query_id: currentPredictionState.query_id || null,
                user_label: selectedUserLabel,
                user_action: selectedUserAction,
                source_note: notesInput.value.trim()
            };

            const response = await fetch('/api/feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                throw new Error(await response.text());
            }

            feedbackSubmittedForCurrentPrediction = true;
            localStorage.setItem('infoshield_feedback_locked', 'true');
            const result = await response.json();
            const fv = result.fake_votes || 0;
            const rv = result.reliable_votes || 0;
            const total = result.total_votes || fv + rv;
            const mvText = result.majority_verdict || result.remembered_verdict;
            const sourceText = result.verdict_source === 'tie_fallback_ml'
                ? 'Tied — ML fallback decides'
                : `Majority: ${fv} Fake vs ${rv} Reliable`;

            showToast(`Vote recorded! ${sourceText} → ${mvText}`, 'success');
            if (fbCard) {
                fbCard.classList.remove('saved-pulse');
                void fbCard.offsetWidth;
                fbCard.classList.add('saved-pulse');
            }
            loadStats();

            const updatedData = Object.assign({}, currentPredictionState, {
                fake_votes: fv,
                reliable_votes: rv,
                is_memory_recall: true,
                verdict_source: result.verdict_source || 'majority_user_vote',
                total_community_feedbacks: total
            });
            renderCommunityVoteBar(updatedData);

            const newReliable = (result.probabilities.reliable * 100).toFixed(1);
            const newFake = (result.probabilities.fake * 100).toFixed(1);
            document.getElementById('rationale-text').innerHTML = `
                ${escapeHtml(currentPredictionState.explanation.rationale)}<br><br>
                <strong style="color:var(--primary);">[Community Vote Saved]:</strong>
                Your feedback is permanently stored on localhost.
                Community tally: <strong>${fv} Fake</strong> vs <strong>${rv} Reliable</strong>.
                Majority verdict: <strong>${escapeHtml(mvText)}</strong>.
                Model online probabilities: <strong>Reliable ${newReliable}%</strong>, <strong>Fake ${newFake}%</strong>.
            `;
        } catch (err) {
            console.error(err);
            showToast(`Feedback failed: ${err.message}`, 'danger');
        } finally {
            feedbackSubmissionPending = false;
            const feedbackLocked = feedbackSubmittedForCurrentPrediction;
            setFeedbackControlsDisabled(feedbackLocked);
            document.getElementById('headline-input').disabled = feedbackLocked;
            document.getElementById('article-input').disabled = feedbackLocked;
            document.getElementById('analyze-btn').disabled = feedbackLocked;
            document.getElementById('clear-btn').disabled = false;
            submitBtn.textContent = feedbackLocked
                ? 'Feedback submitted. Clear to analyze another claim.'
                : 'Teach Model & Save to user_feedback Dataset';
        }
    });
}

/* ----------------- 8. Red-Teaming Arena (2x3 Grid + Search/Filter) ----------------- */
async function loadRedTeamCategories() {
    const grid = document.getElementById('redteam-category-grid');
    if (!grid) return;

    try {
        const res = await fetch('/api/redteam/categories');
        if (!res.ok) return;
        allRedTeamCategories = await res.json();
        renderCategoryGrid(allRedTeamCategories);
        setupCategoryBackAndFilter();
    } catch (e) {
        console.error('Failed to load redteam categories:', e);
    }
}

function renderCategoryGrid(categories) {
    const grid = document.getElementById('redteam-category-grid');
    const detailView = document.getElementById('redteam-detail-view');
    const breadcrumb = document.getElementById('redteam-breadcrumb');

    grid.style.display = 'grid';
    detailView.style.display = 'none';
    breadcrumb.style.display = 'none';
    grid.innerHTML = '';

    categories.forEach((cat, idx) => {
        const fakeCount = cat.examples.filter(e => e.expected.toLowerCase().includes('fake')).length;
        const total = cat.examples.length || 1;
        const fakePct = Math.round((fakeCount / total) * 100);
        const relPct = 100 - fakePct;

        const card = document.createElement('div');
        card.className = 'category-card';
        card.style.animationDelay = `${idx * 55}ms`;
        card.innerHTML = `
            <div>
                <div class="category-icon">${cat.icon}</div>
                <h3 class="category-card-title">${escapeHtml(cat.title)}</h3>
                <p class="category-card-desc">${escapeHtml(cat.description)}</p>
            </div>
            <div>
                <div class="category-ratio-bar" title="${fakeCount} Fake / ${total - fakeCount} Reliable">
                    <div class="ratio-seg-fake" style="width:${fakePct}%"></div>
                    <div class="ratio-seg-rel" style="width:${relPct}%"></div>
                </div>
                <div class="category-card-footer">
                    <span class="category-case-badge">${cat.examples.length} Verified Cases</span>
                    <span class="category-explore-link">Explore Cases →</span>
                </div>
            </div>
        `;

        card.addEventListener('click', () => openCategoryDetail(cat));
        grid.appendChild(card);
    });
}

function openCategoryDetail(category) {
    activeCategory = category;
    const grid = document.getElementById('redteam-category-grid');
    const detailView = document.getElementById('redteam-detail-view');
    const breadcrumb = document.getElementById('redteam-breadcrumb');
    const searchInput = document.getElementById('redteam-search-input');

    grid.style.display = 'none';
    detailView.style.display = 'block';
    breadcrumb.style.display = 'block';

    document.getElementById('current-category-title').textContent = `${category.icon} ${category.title}`;
    document.getElementById('current-category-desc').textContent = `${category.description} (${category.examples.length} curated benchmark cases)`;

    if (searchInput) searchInput.value = '';
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    document.querySelector('.filter-pill[data-filter="all"]').classList.add('active');

    renderCategoryExamples(category.examples);
}

function renderCategoryExamples(examples) {
    const container = document.getElementById('redteam-examples-container');
    container.innerHTML = '';

    if (!examples.length) {
        container.innerHTML = '<div class="table-empty">No matching benchmark cases found.</div>';
        return;
    }

    examples.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'redteam-item';
        div.style.animationDelay = `${Math.min(idx * 30, 320)}ms`;
        const isFake = item.expected.toLowerCase().includes('fake');
        const badgeClass = isFake ? 'fake' : 'reliable';
        const badgeIcon = isFake ? '👎' : '👍';

        div.innerHTML = `
            <div style="flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap;">
                    <span class="redteam-tag">${escapeHtml(item.tag)}</span>
                    <span class="badge-groundtruth ${badgeClass}">${badgeIcon} Ground Truth: ${escapeHtml(item.expected)}</span>
                </div>
                <div class="redteam-headline">${escapeHtml(item.headline)}</div>
                <div class="redteam-text">"${escapeHtml(item.article)}"</div>
            </div>
            <button class="chip-btn test-sample-btn">
                Test in Scanner →
            </button>
        `;

        div.querySelector('.test-sample-btn').addEventListener('click', () => {
            document.getElementById('headline-input').value = item.headline;
            document.getElementById('article-input').value = item.article;
            document.getElementById('headline-input').dispatchEvent(new Event('input'));
            document.querySelector('[data-tab="scanner-tab"]').click();
            document.getElementById('analyze-btn').click();
        });

        container.appendChild(div);
    });
}

function setupCategoryBackAndFilter() {
    const backBtn = document.getElementById('back-to-categories-btn');
    const searchInput = document.getElementById('redteam-search-input');

    backBtn.addEventListener('click', () => {
        renderCategoryGrid(allRedTeamCategories);
    });

    function applyCombinedFilters() {
        if (!activeCategory) return;
        const activePill = document.querySelector('.filter-pill.active');
        const filter = activePill ? activePill.getAttribute('data-filter') : 'all';
        const q = (searchInput ? searchInput.value : '').trim().toLowerCase();

        const filtered = activeCategory.examples.filter(e => {
            const matchesType = filter === 'all' || e.expected.toLowerCase().includes(filter.toLowerCase());
            const matchesSearch = !q ||
                (e.headline || '').toLowerCase().includes(q) ||
                (e.article || '').toLowerCase().includes(q) ||
                (e.tag || '').toLowerCase().includes(q);
            return matchesType && matchesSearch;
        });

        renderCategoryExamples(filtered);
    }

    const filterPills = document.querySelectorAll('.filter-pill');
    filterPills.forEach(pill => {
        pill.addEventListener('click', () => {
            filterPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            applyCombinedFilters();
        });
    });

    if (searchInput) {
        searchInput.addEventListener('input', applyCombinedFilters);
    }
}

/* ----------------- 9. Stats & History Database Rendering ----------------- */
function animateMetricValue(el, target, isPercent = false) {
    if (!el) return;
    const duration = 650;
    const startTime = performance.now();
    function frame(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const val = target * eased;
        el.textContent = isPercent ? `${val.toFixed(1)}%` : Math.round(val).toLocaleString();
        if (progress < 1) requestAnimationFrame(frame);
        else el.textContent = isPercent ? `${target.toFixed(1)}%` : Math.round(target).toLocaleString();
    }
    requestAnimationFrame(frame);
}

async function loadStats(animate = false) {
    try {
        const res = await fetch('/api/stats');
        if (!res.ok) return;
        const stats = await res.json();

        const accPct = stats.test_accuracy * 100;
        const baseSamples = stats.base_samples || 31421;
        const feedbackCount = stats.user_feedback_stats?.total_queries_in_dataset || stats.feedback_samples_learned || 0;
        const vocabSize = stats.vocabulary_size || 30000;

        const badgeText = document.querySelector('.sidebar-stats-text');
        if (badgeText) {
            badgeText.textContent = `Model Active (${accPct.toFixed(1)}%)`;
        }

        const metricAcc = document.getElementById('metric-accuracy');
        const metricSamples = document.getElementById('metric-samples');
        const metricFeedback = document.getElementById('metric-feedback');
        const metricVocab = document.getElementById('metric-vocab');

        if (animate) {
            animateMetricValue(metricAcc, accPct, true);
            animateMetricValue(metricSamples, baseSamples, false);
            animateMetricValue(metricFeedback, feedbackCount, false);
            animateMetricValue(metricVocab, vocabSize, false);
        } else {
            if (metricAcc) metricAcc.textContent = `${accPct.toFixed(1)}%`;
            if (metricSamples) metricSamples.textContent = baseSamples.toLocaleString();
            if (metricFeedback) metricFeedback.textContent = feedbackCount.toLocaleString();
            if (metricVocab) metricVocab.textContent = vocabSize.toLocaleString();
        }
    } catch (e) {
        console.error('Failed to load stats:', e);
    }
}

async function loadHistoryAndFeedbacks() {
    const historyContainer = document.getElementById('history-table-body');

    try {
        const [histRes] = await Promise.all([
            loadFeedbackDataset(),
            fetch('/api/history?limit=15')
        ]);

        if (histRes.ok && historyContainer) {
            const history = await histRes.json();
            historyContainer.innerHTML = history.length ? '' : '<tr><td colspan="6" class="table-empty">No queries logged yet.</td></tr>';
            history.forEach(h => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="max-width:220px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(h.text)}">${escapeHtml(h.text)}</td>
                    <td style="max-width:180px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(h.headline || '')}">${escapeHtml(h.headline || '—')}</td>
                    <td><span class="token-pill ${h.prediction === 1 ? 'fake' : 'reliable'}">${h.effective_verdict || (h.prediction === 1 ? 'Fake' : 'Reliable')}</span></td>
                    <td style="font-family:var(--font-mono); font-weight:600;">${(h.confidence * 100).toFixed(1)}%</td>
                    <td><span class="token-pill" style="font-size:11px; background:var(--bg-subtle); color:var(--text-secondary);">${escapeHtml(h.feedback_status || 'Assumed Accurate')}</span></td>
                    <td style="font-size:11.5px; color:var(--text-muted);">${h.timestamp || 'Just now'}</td>
                `;
                historyContainer.appendChild(tr);
            });
        }
    } catch (e) {
        console.error('Failed to load tables:', e);
    }
}

async function loadFeedbackDataset() {
    const userFeedbackContainer = document.getElementById('user-feedback-table-body');
    if (!userFeedbackContainer) return;

    try {
        const response = await fetch('/api/dataset/user_feedback');
        if (!response.ok) {
            throw new Error(`Feedback dataset request failed: ${response.status}`);
        }

        cachedFeedbackDataset = await response.json();
        renderFilteredFeedbackDataset();
    } catch (e) {
        console.error('Failed to load feedback dataset:', e);
    }
}

setInterval(loadFeedbackDataset, 3000);

function renderFeedbackTable(dataset) {
    const userFeedbackContainer = document.getElementById('user-feedback-table-body');
    if (!userFeedbackContainer) return;

    userFeedbackContainer.innerHTML = dataset.length ? '' : '<tr><td colspan="7" class="table-empty">No matching entries in history.</td></tr>';

    dataset.slice(-15).reverse().forEach(entry => {
        const tr = document.createElement('tr');
        const isFake = entry.effective_label === 1;
        const fv = entry.fake_votes || 0;
        const rv = entry.reliable_votes || 0;
        const total = fv + rv;

        let sourceBadgeHtml = '';
        if (entry.verdict_source === 'majority_user_vote') {
            sourceBadgeHtml = `<span class="token-pill fake" style="font-size:11px;">Majority (${fv}F/${rv}R)</span>`;
        } else if (entry.verdict_source === 'tie_fallback_ml') {
            sourceBadgeHtml = `<span class="token-pill" style="font-size:11px;background:var(--warning-light);color:var(--warning);border:1px solid var(--warning-border);">Tie (${fv}–${rv})</span>`;
        } else {
            sourceBadgeHtml = '<span class="token-pill" style="font-size:11px;background:var(--bg-subtle);color:var(--text-secondary);">ML Model</span>';
        }

        const voteCell = total > 0
            ? `<span style="color:var(--danger);font-weight:700;">👎${fv}</span> / <span style="color:var(--success);font-weight:700;">👍${rv}</span>`
            : '<span style="color:var(--text-muted);font-size:11px;">No votes yet</span>';

        const snippet = entry.headline || entry.text || '';
        tr.innerHTML = `
            <td style="font-family:var(--font-mono); font-weight:700;">#${entry.normalized_key ? entry.normalized_key.slice(0, 6) : '—'}</td>
            <td style="max-width:220px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(snippet)}">${escapeHtml(snippet)}</td>
            <td><span class="token-pill ${entry.model_prediction === 1 ? 'fake' : 'reliable'}">${entry.predicted_verdict || (entry.model_prediction === 1 ? 'Fake' : 'Reliable')}</span></td>
            <td>${voteCell}</td>
            <td><span class="token-pill ${isFake ? 'fake' : 'reliable'}" style="font-weight:700;">${entry.effective_verdict}</span></td>
            <td>${sourceBadgeHtml}</td>
            <td style="font-size:11.5px; color:var(--text-muted);">${(entry.last_updated || entry.first_seen || '').slice(0, 19).replace('T', ' ')}</td>
        `;
        userFeedbackContainer.appendChild(tr);
    });
}

function setupFeedbackSearch() {
    const searchInput = document.getElementById('feedback-search-input');
    if (!searchInput) return;
    searchInput.addEventListener('input', renderFilteredFeedbackDataset);
}

function renderFilteredFeedbackDataset() {
    const query = document.getElementById('feedback-search-input')?.value.trim().toLowerCase() || '';
    if (!query) {
        renderFeedbackTable(cachedFeedbackDataset);
        return;
    }

    const filtered = cachedFeedbackDataset.filter(entry =>
        (entry.headline || '').toLowerCase().includes(query) ||
        (entry.text || '').toLowerCase().includes(query) ||
        (entry.effective_verdict || '').toLowerCase().includes(query)
    );
    renderFeedbackTable(filtered);
}

/* ----------------- 10. Interactive Chrome Extension Demo Preview ----------------- */
function initExtensionPreview() {
    const selectables = document.querySelectorAll('.ext-selectable');
    const popup = document.getElementById('ext-floating-popup');
    const badge = document.getElementById('ext-pop-badge');
    const msg = document.getElementById('ext-pop-msg');
    if (!selectables.length || !popup) return;

    const demos = {
        fake: {
            cls: 'fake',
            badge: 'Fake · 88.0%',
            msg: 'Sensationalist conspiracy framing detected ("concealed", "natural", "whistleblower").'
        },
        reliable: {
            cls: 'reliable',
            badge: 'Reliable · 91.2%',
            msg: 'Structured statistical reporting detected ("nonfarm payroll", "percent", "employment").'
        }
    };

    selectables.forEach(el => {
        el.addEventListener('click', () => {
            selectables.forEach(s => s.classList.remove('active'));
            el.classList.add('active');
            const key = el.getAttribute('data-ext-demo');
            const d = demos[key];
            if (d) {
                popup.className = `ext-floating-popup ${d.cls}`;
                badge.textContent = d.badge;
                msg.textContent = d.msg;
            }
        });
    });
}

/* ----------------- 11. Toast Utility (Top-Right, Capped Stack) ----------------- */
function showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    // Keep at most 2 visible toasts so they never pile up
    while (container.children.length >= 2) {
        container.firstChild.remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'success' ? '✅' : (type === 'danger' ? '❌' : (type === 'warning' ? '⚠️' : 'ℹ️'));
    toast.innerHTML = `<span>${icon}</span> <span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(20px)';
        toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        setTimeout(() => toast.remove(), 260);
    }, 3600);
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
