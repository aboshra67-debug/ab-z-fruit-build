/* AdMob server-side verification (rewarded ads): checks the ECDSA signature Google puts on the callback URL.
   https://developers.google.com/admob/android/ssv */
const crypto = require('crypto');
const https = require('https');
const KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
let cache = { at: 0, keys: null };

function fetchKeys() {
  return new Promise((resolve, reject) => {
    https.get(KEYS_URL, { timeout: 8000 }, res => {
      let b = ''; res.on('data', d => { b += d; if (b.length > 100000) res.destroy(); });
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on('error', reject).on('timeout', function () { this.destroy(new Error('timeout')); });
  });
}
async function getKeys(force) {
  if (process.env.SSV_KEYS_FILE) return JSON.parse(require('fs').readFileSync(process.env.SSV_KEYS_FILE, 'utf8')); // tests only
  if (!force && cache.keys && Date.now() - cache.at < 24 * 3600e3) return cache.keys;
  const j = await fetchKeys(); cache = { at: Date.now(), keys: j }; return j;
}
function b64u(s) { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }

/** rawQuery: the query string exactly as received (no leading '?'). keysJson: the verifier-keys.json object. */
function verify(rawQuery, keysJson) {
  const i = rawQuery.indexOf('&signature=');
  if (i < 0) return { ok: false, why: 'no_signature' };
  const msg = rawQuery.slice(0, i), rest = new URLSearchParams(rawQuery.slice(i + 1));
  const sig = rest.get('signature'), keyId = String(rest.get('key_id') || '');
  if (!sig || !keyId) return { ok: false, why: 'no_key' };
  const k = ((keysJson && keysJson.keys) || []).find(x => String(x.keyId) === keyId);
  if (!k) return { ok: false, why: 'unknown_key' };
  try {
    const pub = crypto.createPublicKey({ key: Buffer.from(k.base64, 'base64'), format: 'der', type: 'spki' });
    const ok = crypto.createVerify('SHA256').update(msg).verify(pub, b64u(sig));
    return ok ? { ok: true, params: new URLSearchParams(msg) } : { ok: false, why: 'bad_signature' };
  } catch (e) { return { ok: false, why: 'verify_error' }; }
}
module.exports = { verify, getKeys };
