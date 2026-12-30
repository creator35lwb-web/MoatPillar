// Shared request and retry policy, embedded by build-workflow.mjs.
function fetchDelay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function retrySourceFetch(request, { msLeft = () => Infinity, reserveMs = 0, includeNetwork = false, logRetry } = {}) {
  return async function (options) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (msLeft() <= 0) throw new Error('TIME_BUDGET_EXCEEDED: skipped to protect the run');
      try {
        return await request(options);
      } catch (error) {
        const message = (error.message || '').toLowerCase();
        const networkErrors = ['enetunreach', 'econnrefused', 'etimedout', 'eai_again', 'ehostunreach', 'enotfound', 'socket hang up'];
        const isNetworkError = networkErrors.some(code => message.includes(code)) || (includeNetwork && message.includes('network'));
        if (isNetworkError && attempt < 2 && msLeft() > reserveMs) {
          if (logRetry) logRetry(attempt + 1, options);
          await fetchDelay(2000 * (attempt + 1));
          continue;
        }
        throw error;
      }
    }
  };
}

// Every source is read as text. Without `encoding`, n8n hands over an answer that is JSON already parsed.
// A page that two parts of a brief need is asked for once. Only an answer is kept: a page that failed can be asked again.
function textReader(request) {
  const answers = new Map();
  return async function (url) {
    if (!answers.has(url)) answers.set(url, await request({ method: 'GET', url, timeout: 20000, encoding: 'text' }));
    return answers.get(url);
  };
}

// A file of ours as last published: as committed, or the copy that the dashboard's website serves. Null when neither
// can be read.
const PUBLISHED = ['https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/', 'https://creator35lwb-web.github.io/MoatPillar/data/'];
async function publishedFile(name, label, { text, fail }) {
  for (const place of PUBLISHED) {
    try { return JSON.parse(await text(place + name)); } catch (e) { fail(label, e); }
  }
  return null;
}
