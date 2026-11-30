'use strict';
// Release opt-in: no Google account mutations on preview or JSON storage.
const WEB='569733152507-1s2ao4iljodcneqcl81oekcefkj7vfla.apps.googleusercontent.com';
const ANDROID='569733152507-sespejf5mblrk0ge9tg0dpa5eq7o52u1.apps.googleusercontent.com';
function ready(env, postgres){return postgres===true && env.ZF_GOOGLE_ENABLED==='1' && env.ZF_PREVIEW_ONLY==='0' && env.ZF_GOOGLE_CLIENT_ID===WEB && env.ZF_GOOGLE_ANDROID_CLIENT_ID===ANDROID;}
module.exports={ready,WEB,ANDROID};
