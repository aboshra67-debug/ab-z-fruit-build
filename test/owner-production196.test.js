'use strict';
const assert=require('node:assert/strict');
const {enabled,check,checkManifest}=require('../owner-production196');
const env={ZF_PREVIEW_ONLY:'0',ZF_OWNER_PRODUCTION:'1',ZF_ADMIN_MODE:'independent',ZF_OWNER_TOKEN:'a'.repeat(64),ZF_ADMIN_USERNAME:'fixture',ZF_ADMIN_VERIFIER:'b'.repeat(32)+':'+ 'c'.repeat(128),ZF_OWNER_ORIGIN:'https://fixture.example'};
const cases=[
()=>assert.equal(enabled(env,null),false),
()=>assert.equal(enabled({...env,ZF_PREVIEW_ONLY:'1'},{}),false),
()=>assert.equal(enabled({...env,ZF_OWNER_PRODUCTION:'0'},{}),false),
()=>assert.equal(check(env,{}),true),
()=>assert.throws(()=>check({...env,ZF_ADMIN_MODE:'ps'},{})),
()=>assert.throws(()=>check({...env,ZF_OWNER_TOKEN:''},{})),
()=>assert.throws(()=>check({...env,ZF_ADMIN_VERIFIER:'bad'},{})),
()=>assert.throws(()=>check({...env,ZF_OWNER_ORIGIN:'http://fixture.example'},{})),
()=>assert.throws(()=>check({...env,ZF_OWNER_ORIGIN:'https://fixture.example/path'},{})),
()=>assert.throws(()=>checkManifest(env,{preview:true})),
()=>assert.throws(()=>checkManifest(env,{})),
()=>assert.throws(()=>checkManifest({...env,ZF_PREVIEW_ONLY:'1'},{preview:false})),
()=>assert.doesNotThrow(()=>checkManifest(env,{preview:false})),
()=>assert.throws(()=>checkManifest({ZF_GOOGLE_ENABLED:'1',ZF_PREVIEW_ONLY:'0'},null)),
()=>assert.doesNotThrow(()=>checkManifest({ZF_PREVIEW_ONLY:'1'},{preview:true})),
];
cases.forEach(f=>f());console.log(cases.length+'/'+cases.length+' PASS: production owner gate fixtures');
