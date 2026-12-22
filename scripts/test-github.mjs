import assert from 'node:assert/strict';
import { test } from 'node:test';
import { github } from '../cloud/github.mjs';

const branch = 'cms/preview';
const ref = '/git/ref/heads/cms/preview';
const refs = '/git/refs/heads/cms/preview';
const token = 'mock-token';
const current = 'a'.repeat(40);
const next = 'b'.repeat(40);
const refBody = sha => ({ object: { sha } });

function client(t, exchanges) {
  const mocked = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const exchange = exchanges[mocked.mock.callCount()];
    assert.ok(exchange, `unexpected ${options.method} ${url}`);
    const { method = 'GET', path, body, accept = 'application/vnd.github+json', response, status = 200 } = exchange;
    assert.equal(url, 'https://api.github.com/repos/arigusee-lang/dec-art-website' + path);
    assert.equal(options.method, method);
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.headers['User-Agent'], 'DecArt CMS');
    assert.equal(options.headers.Accept, accept);
    assert.equal(options.headers['X-GitHub-Api-Version'], '2022-11-28');
    if (body === undefined) {
      assert.equal(options.body, undefined);
    } else {
      assert.equal(options.headers['Content-Type'], 'application/json');
      assert.deepEqual(JSON.parse(options.body), body);
    }
    return response instanceof Uint8Array
      ? new Response(response, { status })
      : Response.json(response ?? {}, { status });
  });
  t.after(() => assert.equal(mocked.mock.callCount(), exchanges.length));
  return github(token);
}

test('reads an exact branch and returns null for a missing ref', async t => {
  const api = client(t, [
    { path: ref, response: refBody(current) },
    { path: '/git/ref/heads/missing', status: 404 },
  ]);
  assert.equal(await api.head(branch), current);
  assert.equal(await api.head('missing'), null);
});

test('reads unmodified bytes from the supplied commit and returns null for a missing file', async t => {
  const bytes = Uint8Array.of(0, 13, 10, 128, 255);
  const accept = 'application/vnd.github.raw+json';
  const api = client(t, [
    { path: `/contents/images/with%20%23%3F.jpg?ref=${current}`, accept, response: bytes },
    { path: `/contents/missing.html?ref=${current}`, accept, status: 404 },
  ]);
  assert.deepEqual(await api.read(current, 'images/with #?.jpg'), bytes);
  assert.equal(await api.read(current, 'missing.html'), null);
});

test('commits text and binary files to the existing tree with a non-force ref update', async t => {
  const files = new Map([
    ['content/test.html', 'A & B'],
    ['images/test.jpg', Uint8Array.of(255, 0, 128)],
  ]);
  const api = client(t, [
    { path: ref, response: refBody(current) },
    { path: `/git/commits/${current}`, response: { tree: { sha: 'base-tree' } } },
    { method: 'POST', path: '/git/blobs', body: { content: '/wCA', encoding: 'base64' }, response: { sha: 'image-blob' }, status: 201 },
    {
      method: 'POST', path: '/git/trees', response: { sha: 'updated-tree' }, status: 201,
      body: { base_tree: 'base-tree', tree: [
        { path: 'content/test.html', mode: '100644', type: 'blob', content: 'A & B' },
        { path: 'images/test.jpg', mode: '100644', type: 'blob', sha: 'image-blob' },
      ] },
    },
    {
      method: 'POST', path: '/git/commits', response: { sha: next }, status: 201,
      body: { message: 'Save draft', tree: 'updated-tree', parents: [current] },
    },
    { method: 'PATCH', path: refs, body: { sha: next, force: false }, response: refBody(next) },
  ]);
  assert.equal(await api.commit(branch, current, files, 'Save draft'), next);
});

test('rejects a stale head before writing Git objects', async t => {
  const api = client(t, [{ path: ref, response: refBody(next) }]);
  await assert.rejects(api.commit(branch, current, new Map(), 'Save draft'), { status: 409 });
});

for (const status of [409, 422]) {
  test(`reports a concurrent ref update as a conflict after HTTP ${status}`, async t => {
    const files = new Map([['index.html', 'updated']]);
    const api = client(t, [
      { path: ref, response: refBody(current) },
      { path: `/git/commits/${current}`, response: { tree: { sha: 'base-tree' } } },
      {
        method: 'POST', path: '/git/trees', response: { sha: 'updated-tree' }, status: 201,
        body: { base_tree: 'base-tree', tree: [
          { path: 'index.html', mode: '100644', type: 'blob', content: 'updated' },
        ] },
      },
      {
        method: 'POST', path: '/git/commits', response: { sha: next }, status: 201,
        body: { message: 'Save draft', tree: 'updated-tree', parents: [current] },
      },
      { method: 'PATCH', path: refs, body: { sha: next, force: false }, status },
      ...(status === 422 ? [{ path: ref, response: refBody('concurrent-head') }] : []),
    ]);
    await assert.rejects(api.commit(branch, current, files, 'Save draft'), { status: 409 });
  });
}

test('omits API response details from errors', async t => {
  const api = client(t, [{ path: ref, status: 401, response: { message: token } }]);
  await assert.rejects(api.head(branch), { status: 401, message: 'GitHub GET failed (HTTP 401)' });
});

test('rejects redirects without following them with credentials', async t => {
  const api = client(t, [{ path: ref, status: 302 }]);
  await assert.rejects(api.head(branch), { status: 302 });
});
