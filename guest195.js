'use strict';
const crypto = require('node:crypto');
const valid = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const hash = s => crypto.createHash('sha256').update('zf-guest-v1\0'+s).digest('hex');
function matches(wallet, proof) {
  return !!wallet && valid(wallet.guestHash) && valid(proof) && crypto.timingSafeEqual(Buffer.from(wallet.guestHash,'hex'),Buffer.from(hash(proof),'hex'));
}
// Existing wallets without a credential are deliberately not first-claim enrolled.
// Legacy guest IDs are not proof of ownership. Recovery must be separately authorized.
function hello(wallet, proof, requireNew = false) {
  if (wallet?.guestHash) return matches(wallet,proof) ? {ok:true} : {ok:false,code:'guest_auth_required'};
  if (wallet) return {ok:true,legacy:!wallet.identity};
  if (valid(proof)) return {ok:true,enroll:hash(proof)};
  return requireNew ? {ok:false,code:'guest_auth_required'} : {ok:true,legacy:true};
}
function mayLink(wallet, proof) {
  if (!wallet) return 'sync_first';
  if (wallet.blocked) return 'blocked';
  if (wallet.identity) return null; // bind verifies the Google subject itself
  if (!wallet.guestHash) return 'legacy_recovery_required';
  return matches(wallet,proof) ? null : 'guest_auth_required';
}
module.exports={hello,mayLink,matches};
