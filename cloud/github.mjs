import { Buffer } from 'node:buffer';

const repository = 'https://api.github.com/repos/arigusee-lang/dec-art-website';
const json = 'application/vnd.github+json';
const raw = 'application/vnd.github.raw+json';

function encodePath(path) {
  const segments = path.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..')) {
    throw new Error('Invalid GitHub path');
  }
  return segments.map(segment => encodeURIComponent(segment)).join('/');
}

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function stale() {
  return failure(409, 'The GitHub branch changed. Reload and try again.');
}

export function github(token) {
  async function request(path, { method = 'GET', body, accept = json, missing = false } = {}) {
    const headers = {
      'Accept': accept,
      'Authorization': `Bearer ${token}`,
      'User-Agent': 'DecArt CMS',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    // Older Workers compatibility dates reject redirect:"error" before fetching.
    // Manual mode plus the non-2xx check below also forbids following redirects.
    let response;
    try {
      response = await fetch(repository + path, {
        method, headers, body: JSON.stringify(body), redirect: 'manual',
      });
    } catch {
      throw failure(502, 'GitHub request failed');
    }
    if (missing && response.status === 404) return null;
    if (!response.ok) throw failure(response.status, `GitHub ${method} failed (HTTP ${response.status})`);
    return response;
  }

  async function post(path, body) {
    const response = await request(path, { method: 'POST', body });
    return response.json();
  }

  async function head(branch) {
    const response = await request(`/git/ref/heads/${encodePath(branch)}`, { missing: true });
    return response === null ? null : (await response.json()).object.sha;
  }

  async function read(sha, path) {
    const response = await request(`/contents/${encodePath(path)}?ref=${encodeURIComponent(sha)}`, {
      accept: raw, missing: true,
    });
    return response === null ? null : new Uint8Array(await response.arrayBuffer());
  }

  async function commit(branch, expectedSha, files, message) {
    if (!expectedSha || await head(branch) !== expectedSha) throw stale();

    const currentResponse = await request(`/git/commits/${encodeURIComponent(expectedSha)}`);
    const current = await currentResponse.json();
    const entries = [];
    for (const [path, content] of files) {
      const entry = { path, mode: '100644', type: 'blob' };
      if (typeof content === 'string') {
        entry.content = content;
      } else {
        const blob = await post('/git/blobs', {
          content: Buffer.from(content).toString('base64'), encoding: 'base64',
        });
        entry.sha = blob.sha;
      }
      entries.push(entry);
    }
    const tree = await post('/git/trees', { base_tree: current.tree.sha, tree: entries });
    const next = await post('/git/commits', { message, tree: tree.sha, parents: [expectedSha] });

    try {
      await request(`/git/refs/heads/${encodePath(branch)}`, {
        method: 'PATCH', body: { sha: next.sha, force: false },
      });
    } catch (error) {
      if (error.status === 409) throw stale();
      if ((error.status === 404 || error.status === 422) && await head(branch) !== expectedSha) throw stale();
      throw error;
    }
    return next.sha;
  }

  return { head, read, commit };
}
