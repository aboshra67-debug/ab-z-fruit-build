'use strict';
// Do not enable before independently verifying backup and migration.
function enabled(env,pg){return Boolean(pg)&&env.ZF_PREVIEW_ONLY==='0'&&env.ZF_OWNER_PRODUCTION==='1';}
function check(env,pg){if(!enabled(env,pg))return false;
 if(env.ZF_ADMIN_MODE!=='independent'||!/^[a-f0-9]{64}$/.test(env.ZF_OWNER_TOKEN||'')||!/^[a-z0-9_-]{3,40}$/.test(env.ZF_ADMIN_USERNAME||'')||!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(env.ZF_ADMIN_VERIFIER||''))throw Error('production_owner_credentials_required');
 const url=new URL(env.ZF_OWNER_ORIGIN||'');if(url.protocol!=='https:'||url.origin!==env.ZF_OWNER_ORIGIN||url.username||url.password)throw Error('production_owner_origin_required');
 return true;
}
function checkManifest(env,manifest){if(env.ZF_OWNER_PRODUCTION==='1'||env.ZF_GOOGLE_ENABLED==='1'){if(env.ZF_PREVIEW_ONLY!=='0'||manifest?.preview!==false)throw Error('verified_production_import_required');}}
module.exports={enabled,check,checkManifest};
