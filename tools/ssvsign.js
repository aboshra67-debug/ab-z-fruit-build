// test helper: node ssvsign.js init <dir>  |  node ssvsign.js sign <dir> "<query>"   (fake "Google" keys for the stage-5 tests)
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const [, , cmd, dir, q] = process.argv;
if (cmd === 'init') {
  const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.writeFileSync(path.join(dir, 'keys.json'), JSON.stringify({ keys: [{ keyId: 4242, pem: '', base64: kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }] }));
  fs.writeFileSync(path.join(dir, 'priv.pem'), kp.privateKey.export({ type: 'pkcs8', format: 'pem' }));
} else {
  const priv = crypto.createPrivateKey(fs.readFileSync(path.join(dir, 'priv.pem')));
  const sg = crypto.createSign('SHA256').update(q).sign(priv).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  process.stdout.write(q + '&signature=' + sg + '&key_id=4242');
}
