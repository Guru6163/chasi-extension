# Chasi Prospect Intel

Chrome extension for equipment dealers to research potential customers on any company website and generate personalized outreach emails.

## What it does

When you're on a prospect's website, click the extension icon to open a side panel with:

- **Company snapshot** — AI-generated summary of what they do
- **Why reach out now** — Top signals from news, contracts, and site content
- **Ready to send email** — Editable outreach draft with a one-click copy button

Data sources: Firecrawl (website scrape), Google News RSS, USASpending.gov (federal contracts), and OpenAI (gpt-4o).

## Setup

### 1. Firecrawl API key

1. Go to [firecrawl.dev](https://firecrawl.dev) and create an account.
2. Open the dashboard and copy your API key.
3. Paste it into `config.js` as `FIRECRAWL_API_KEY`.

### 2. OpenAI API key

1. Go to [platform.openai.com](https://platform.openai.com) and sign in.
2. Navigate to **API keys** and create a new secret key.
3. Paste it into `config.js` as `OPENAI_API_KEY`.

### 3. Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this project folder (`chasi-extension`)

### 4. Test it

1. Visit any company website (e.g. a construction or logistics firm).
2. Click the **Chasi Prospect Intel** icon in the toolbar.
3. The side panel opens and runs research automatically.
4. Wait for the loading state to finish, then review the snapshot, signals, and email.
5. Use **Copy email** or edit the textarea before sending.

## File structure

```
manifest.json    — Extension manifest (MV3, side panel)
background.js    — Opens side panel on icon click
config.js        — API keys (edit before use)
sidebar.html     — Side panel markup
sidebar.css      — Side panel styles (380px wide)
sidebar.js       — Research flow and API calls
README.md        — This file
```

## Notes

- API calls run in `sidebar.js` (not the background worker) to avoid CORS issues in the panel context.
- If Firecrawl fails, research continues using the domain name and other sources.
- Google News and USASpending may return no results; the extension handles that gracefully.
- USASpending.gov does not require an API key.

## Troubleshooting

- **"Add your OpenAI API key"** — Update `config.js` with a valid key.
- **Empty or weak results** — Try a company's homepage; some sites block scrapers.
- **Side panel doesn't open** — Reload the extension on `chrome://extensions` and click the icon again.
- Check the side panel DevTools console (right-click inside the panel → Inspect) for `[Chasi]` debug logs.
