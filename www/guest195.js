/* Device proof for newly enrolled guests; never sent to an override URL. */
(function(){'use strict';var TRUST='wss://challenge-server-production-31308fc7.up.railway.app',KEY='zf195_guest_proof_v1';
window.ZFGuest195={proof:function(url){if(url!==TRUST)return '';try{var p=localStorage.getItem(KEY);if(/^[a-f0-9]{64}$/.test(p||''))return p;var a=new Uint8Array(32);crypto.getRandomValues(a);p=Array.prototype.map.call(a,function(b){return ('0'+b.toString(16)).slice(-2);}).join('');localStorage.setItem(KEY,p);return localStorage.getItem(KEY)===p?p:'';}catch(e){return '';}}};})();
