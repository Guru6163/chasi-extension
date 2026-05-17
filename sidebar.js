function buildSystemPrompt(industry) {
  return `You are a sales assistant for an equipment dealer.
The prospect company is in the ${industry} industry.
Given information about this company, write:
1. A 2-sentence company summary
2. The top 3 most interesting signals that suggest they need equipment RIGHT NOW
   (focus on signals relevant to the ${industry} industry)
3. A short personalized outreach email (max 100 words) mentioning specific
   equipment relevant to the ${industry} industry
   (e.g. Construction = cranes/excavators, Agriculture = tractors/harvesters,
   Logistics = forklifts/conveyor systems, Mining = haul trucks/drills)
Format response as JSON with keys: summary, signals (array), email`;
}

const FIRECRAWL_SCRAPE_URL = 'https://api.firecrawl.dev/v1/scrape';
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const USASPENDING_URL = 'https://api.usaspending.gov/api/v2/search/spending_by_award/';
const GOOGLE_NEWS_RSS_BASE = 'https://news.google.com/rss/search';

const DOMAIN_WORD_SUFFIXES = [
  'construction',
  'agriculture',
  'logistics',
  'warehousing',
  'manufacturing',
  'mining',
  'infrastructure',
  'utilities',
  'industrial',
  'equipment',
  'building',
  'builders',
  'energy',
  'trucking',
  'transport',
];

const $toolbar = document.getElementById('toolbar');
const $toolbarCompanyName = document.getElementById('toolbar-company-name');
const $toolbarDomain = document.getElementById('toolbar-domain');
const $landing = document.getElementById('landing');
const $landingForm = document.getElementById('landing-form');
const $companyInput = document.getElementById('company-input');
const $industrySelect = document.getElementById('industry-select');
const $researchBtn = document.getElementById('research-btn');
const $loading = document.getElementById('loading');
const $loadingText = document.getElementById('loading-text');
const $error = document.getElementById('error');
const $errorMessage = document.getElementById('error-message');
const $results = document.getElementById('results');
const $summary = document.getElementById('summary');
const $signals = document.getElementById('signals');
const $email = document.getElementById('email');
const $copyBtn = document.getElementById('copy-btn');
const $copyFeedback = document.getElementById('copy-feedback');
const $refreshBtn = document.getElementById('refresh-btn');
const $retryBtn = document.getElementById('retry-btn');
const $backBtn = document.getElementById('back-btn');

let currentTab = null;
let selectedIndustry = '';

document.addEventListener('DOMContentLoaded', () => {
  console.log('[Chasi] Sidebar loaded');
  $landingForm.addEventListener('submit', onLandingSubmit);
  $industrySelect.addEventListener('change', updateResearchButtonState);
  $refreshBtn.addEventListener('click', () => runResearch());
  $retryBtn.addEventListener('click', () => runResearch());
  $backBtn.addEventListener('click', showLanding);
  $copyBtn.addEventListener('click', copyEmail);
  initLanding();
});

function showView(view) {
  $landing.classList.toggle('hidden', view !== 'landing');
  $loading.classList.toggle('hidden', view !== 'loading');
  $error.classList.toggle('hidden', view !== 'error');
  $results.classList.toggle('hidden', view !== 'results');
  $toolbar.classList.toggle('hidden', view === 'landing');
}

function showLanding() {
  console.log('[Chasi] Showing landing screen');
  $summary.textContent = '';
  $signals.innerHTML = '';
  $email.value = '';
  showView('landing');
}

async function initLanding() {
  showView('landing');
  updateResearchButtonState();

  try {
    currentTab = await getActiveTab();
    const { domain } = parseTabInfo(currentTab);
    if (domain) {
      $companyInput.value = companyNameFromDomain(domain);
      console.log('[Chasi] Prefilled company name from domain:', domain);
    }
  } catch (err) {
    console.warn('[Chasi] Could not prefill company name:', err.message);
  }
}

function updateResearchButtonState() {
  const hasIndustry = Boolean($industrySelect.value);
  $researchBtn.disabled = !hasIndustry;
}

function onLandingSubmit(event) {
  event.preventDefault();
  const companyName = $companyInput.value.trim();
  const industry = $industrySelect.value;

  if (!companyName) {
    $companyInput.focus();
    return;
  }
  if (!industry) {
    $industrySelect.focus();
    return;
  }

  selectedIndustry = industry;
  console.log('[Chasi] Research requested:', { companyName, industry });
  runResearch(companyName);
}

function showError(message) {
  console.error('[Chasi] Error:', message);
  $errorMessage.textContent = message;
  showView('error');
}

function setToolbarContext(companyName, domain) {
  $toolbarCompanyName.textContent = companyName;
  if (domain) {
    $toolbarDomain.textContent = domain;
    $toolbarDomain.classList.remove('hidden');
  } else {
    $toolbarDomain.classList.add('hidden');
  }
}

async function runResearch(companyNameOverride) {
  console.log('[Chasi] Starting research…');
  showView('loading');

  const companyName = (companyNameOverride || $companyInput.value.trim()).trim();
  const industry = selectedIndustry || $industrySelect.value;

  if (!companyName) {
    showLanding();
    return;
  }
  if (!industry) {
    showLanding();
    return;
  }

  selectedIndustry = industry;

  try {
    currentTab = await getActiveTab();
    const { url, domain } = parseTabInfo(currentTab);
    console.log('[Chasi] Tab info:', { url, domain, companyName, industry });

    if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://')) {
      showError('Open a company website first, then click the extension icon.');
      return;
    }

    setToolbarContext(companyName, domain);
    $loadingText.textContent = `Gathering intel on ${companyName}…`;

    const [scrapeResult, newsResult, contractsResult] = await Promise.all([
      scrapeWithFirecrawl(url, domain, companyName),
      fetchGoogleNews(companyName),
      fetchUsaSpending(companyName),
    ]);

    console.log('[Chasi] Research data collected:', {
      scrape: scrapeResult.ok,
      newsCount: newsResult.articles.length,
      contractsCount: contractsResult.contracts.length,
    });

    const researchPayload = buildResearchPayload({
      url,
      domain,
      companyName,
      industry,
      scrapeResult,
      newsResult,
      contractsResult,
    });

    const aiResult = await generateWithOpenAI(researchPayload, industry);
    renderResults(aiResult);
    showView('results');
    console.log('[Chasi] Research complete');
  } catch (err) {
    showError(err.message || 'Something went wrong. Please try again.');
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    throw new Error('Could not find the active tab.');
  }
  return tab;
}

function parseTabInfo(tab) {
  const url = tab.url || '';
  let domain = '';

  try {
    const parsed = new URL(url);
    domain = parsed.hostname.replace(/^www\./i, '');
  } catch {
    domain = '';
  }

  return { url, domain };
}

function companyNameFromDomain(domain) {
  if (!domain) return '';

  const base = domain.split('.')[0].toLowerCase();
  if (!base) return '';

  for (const suffix of DOMAIN_WORD_SUFFIXES) {
    if (base.endsWith(suffix) && base.length > suffix.length) {
      const prefix = base.slice(0, -suffix.length);
      return `${formatNamePart(prefix)} ${formatNamePart(suffix)}`.trim();
    }
  }

  return formatNamePart(base);
}

function formatNamePart(part) {
  if (!part) return '';
  return part
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

async function scrapeWithFirecrawl(url, domain, companyName) {
  console.log('[Chasi] Firecrawl: scraping', url);

  if (!FIRECRAWL_API_KEY || FIRECRAWL_API_KEY === 'YOUR_FIRECRAWL_KEY') {
    console.warn('[Chasi] Firecrawl API key not configured — using domain fallback');
    return {
      ok: false,
      markdown: '',
      fallback: `Company website: ${domain || companyName}. No page content scraped.`,
    };
  }

  try {
    const response = await fetch(FIRECRAWL_SCRAPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${FIRECRAWL_API_KEY}`,
      },
      body: JSON.stringify({
        url,
        formats: ['markdown'],
        onlyMainContent: true,
      }),
    });

    const data = await response.json();
    console.log('[Chasi] Firecrawl response status:', response.status);

    if (!response.ok) {
      throw new Error(data.error || data.message || `Firecrawl error ${response.status}`);
    }

    const markdown = data?.data?.markdown || data?.markdown || '';
    if (!markdown) {
      throw new Error('Firecrawl returned empty content');
    }

    return {
      ok: true,
      markdown: truncate(markdown, 8000),
      fallback: null,
    };
  } catch (err) {
    console.warn('[Chasi] Firecrawl failed, using fallback:', err.message);
    return {
      ok: false,
      markdown: '',
      fallback: `Company domain: ${domain || companyName}. Website scrape unavailable (${err.message}).`,
    };
  }
}

async function fetchGoogleNews(companyName) {
  const query = encodeURIComponent(companyName);
  const rssUrl = `${GOOGLE_NEWS_RSS_BASE}?q=${query}&hl=en-US&gl=US&ceid=US:en`;
  console.log('[Chasi] Google News RSS:', rssUrl);

  try {
    const response = await fetch(rssUrl);
    if (!response.ok) {
      throw new Error(`News fetch failed (${response.status})`);
    }

    const xmlText = await response.text();
    const articles = parseGoogleNewsRss(xmlText);
    console.log('[Chasi] Google News articles:', articles.length);
    return { articles };
  } catch (err) {
    console.warn('[Chasi] Google News failed:', err.message);
    return { articles: [] };
  }
}

function parseGoogleNewsRss(xmlText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const items = Array.from(doc.querySelectorAll('item')).slice(0, 3);

  return items.map((item) => ({
    title: item.querySelector('title')?.textContent?.trim() || 'Untitled',
    link: item.querySelector('link')?.textContent?.trim() || '',
  }));
}

async function fetchUsaSpending(companyName) {
  console.log('[Chasi] USASpending search:', companyName);

  try {
    const response = await fetch(USASPENDING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filters: {
          recipient_search_text: [companyName],
          award_type_codes: ['A', 'B', 'C', 'D'],
        },
        fields: ['Award Amount', 'Recipient Name', 'Award Type', 'Description'],
        limit: 3,
      }),
    });

    if (!response.ok) {
      throw new Error(`USASpending error ${response.status}`);
    }

    const data = await response.json();
    const results = data?.results || [];
    console.log('[Chasi] USASpending contracts:', results.length);

    const contracts = results.map((row) => ({
      recipient: row['Recipient Name'] ?? '',
      amount: row['Award Amount'],
      type: row['Award Type'] || row['Contract Award Type'] || '',
      description: row['Description'] ?? '',
    }));

    return { contracts };
  } catch (err) {
    console.warn('[Chasi] USASpending failed:', err.message);
    return { contracts: [] };
  }
}

function buildResearchPayload({
  url,
  domain,
  companyName,
  industry,
  scrapeResult,
  newsResult,
  contractsResult,
}) {
  const websiteContent = scrapeResult.ok
    ? scrapeResult.markdown
    : scrapeResult.fallback;

  const newsSection =
    newsResult.articles.length > 0
      ? newsResult.articles
          .map((a, i) => `${i + 1}. ${a.title}${a.link ? ` (${a.link})` : ''}`)
          .join('\n')
      : 'No recent news articles found.';

  const contractsSection =
    contractsResult.contracts.length > 0
      ? contractsResult.contracts
          .map((c, i) => {
            const amount = c.amount ? `$${Number(c.amount).toLocaleString()}` : 'N/A';
            return `${i + 1}. ${c.recipient || companyName} — ${amount} — ${c.type || 'Award'} — ${c.description || 'No description'}`;
          })
          .join('\n')
      : 'No recent federal contracts found.';

  return {
    companyName,
    domain,
    url,
    industry,
    websiteContent,
    newsSection,
    contractsSection,
  };
}

async function generateWithOpenAI(payload, industry) {
  console.log('[Chasi] OpenAI: generating insights…');

  if (!OPENAI_API_KEY || OPENAI_API_KEY === 'YOUR_OPENAI_KEY') {
    throw new Error('Add your OpenAI API key in config.js to generate outreach content.');
  }

  const userContent = `Here is the research data:

Company: ${payload.companyName}
Industry: ${payload.industry}
Domain: ${payload.domain}
Website URL: ${payload.url}

--- Website content ---
${payload.websiteContent}

--- Recent news ---
${payload.newsSection}

--- Federal contracts (USASpending) ---
${payload.contractsSection}`;

  const response = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(industry) },
        { role: 'user', content: userContent },
      ],
    }),
  });

  const data = await response.json();
  console.log('[Chasi] OpenAI response status:', response.status);

  if (!response.ok) {
    const errMsg = data?.error?.message || `OpenAI error ${response.status}`;
    throw new Error(errMsg);
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenAI returned an empty response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Could not parse AI response. Please try again.');
  }

  return {
    summary: parsed.summary || 'No summary available.',
    signals: Array.isArray(parsed.signals) ? parsed.signals.slice(0, 3) : [],
    email: parsed.email || '',
  };
}

function renderResults({ summary, signals, email }) {
  $summary.textContent = summary;
  $signals.innerHTML = '';

  const signalItems = signals.length > 0 ? signals : ['No strong signals found — personalize based on their website.'];
  signalItems.forEach((signal) => {
    const li = document.createElement('li');
    li.textContent = signal;
    $signals.appendChild(li);
  });

  $email.value = email;
}

async function copyEmail() {
  const text = $email.value.trim();
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    $copyFeedback.classList.remove('hidden');
    setTimeout(() => $copyFeedback.classList.add('hidden'), 2000);
    console.log('[Chasi] Email copied to clipboard');
  } catch (err) {
    console.error('[Chasi] Copy failed:', err);
    $email.select();
    document.execCommand('copy');
    $copyFeedback.classList.remove('hidden');
    setTimeout(() => $copyFeedback.classList.add('hidden'), 2000);
  }
}

function truncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen)}\n\n[truncated]`;
}
