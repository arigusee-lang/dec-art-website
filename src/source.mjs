import { readFileSync, statSync } from 'node:fs';

export const source = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
export const isAsset = path => statSync(path).isFile();
