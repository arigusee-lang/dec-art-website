import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const project = 'my-personal-221111';
const args = ['hosting:channel:deploy', 'cms', '--project', project, '--expires', '7d',
  '--non-interactive', '--no-authorized-domains', '--json'];

export async function publishPreview() {
  // Only constant arguments go to cmd.exe. No request values or CMS credentials.
  const windows = process.platform === 'win32';
  const { CMS_USER, CMS_PASSWORD, ...env } = process.env;
  try {
    const { stdout } = await run(windows ? 'cmd.exe' : 'firebase',
      windows ? ['/d', '/c', 'firebase.cmd', ...args] : args, { env, windowsHide: true });
    const url = stdout.match(/https:\/\/my-personal-221111--cms-[a-z0-9-]+\.web\.app\b/i)?.[0];
    return { url };
  } catch (error) {
    const login = /firebase login|failed to authenticate|no authorized accounts/i.test(error.stdout + error.stderr);
    throw Object.assign(new Error(login
      ? 'Потрібен вхід у Firebase. Виконайте firebase login у терміналі.'
      : 'Не вдалося опублікувати. Перевірте Firebase CLI, доступ до проєкту та мережу.'), {status:502});
  }
}
