import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const digest = value => createHash('sha256').update(value).digest();

export function adminAuth() {
  const file = '.cms.local.json';
  let username = process.env.CMS_USER, password = process.env.CMS_PASSWORD;
  if (username === undefined && password === undefined) {
    let raw;
    try {
      raw = readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      raw = JSON.stringify({ username: 'admin', password: randomBytes(18).toString('base64url') }, null, 2);
      writeFileSync(file, raw, { flag: 'wx', mode: 0o600 });
    }
    try {
      ({ username, password } = JSON.parse(raw));
    } catch {
      throw new Error('Invalid .cms.local.json');
    }
    console.log('CMS login details: ' + file);
  }
  if (typeof username !== 'string' || !username.trim() || /[:\r\n]/.test(username) ||
      typeof password !== 'string' || password.trim().length < 12) {
    throw new Error('Set a CMS username and a password of at least 12 characters.');
  }
  const expected = digest('Basic ' + Buffer.from(username + ':' + password).toString('base64'));
  return (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (timingSafeEqual(expected, digest(req.headers.authorization || ''))) return true;
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="DecArt CMS", charset="UTF-8"' }).end();
    return false;
  };
}
