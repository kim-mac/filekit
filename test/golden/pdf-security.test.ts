import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { getDocument, PasswordResponses, PermissionFlag } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, expect, it } from 'vitest';
import { decryptPdf, protectPdf, rewritePdf, unlockPdf } from '../../lib/workers/pdf/unlock';

const require = createRequire(import.meta.url);
const encode = (password: string) => new TextEncoder().encode(password);
const fixture = async (name: string) => new Blob([
  new Uint8Array(await readFile(new URL(`../fixtures/pdf/${name}.pdf`, import.meta.url))),
]);
const load = async (file: Blob, password?: string) => getDocument({
  data: new Uint8Array(await file.arrayBuffer()), password,
});

const editing = [PermissionFlag.MODIFY_CONTENTS, PermissionFlag.MODIFY_ANNOTATIONS,
  PermissionFlag.FILL_INTERACTIVE_FORMS, PermissionFlag.ASSEMBLE];
const printing = [PermissionFlag.PRINT, PermissionFlag.PRINT_HIGH_QUALITY];
let wasm: Uint8Array;

beforeAll(async () => {
  wasm = new Uint8Array(await readFile(require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm')));
});

it('requires a password, rejects a wrong password, and uses AES-256 for streams and strings', async () => {
  const password = encode('filekit-golden');
  const protectedPdf = await protectPdf(await fixture('mixed'), password, { print: false, copy: false, edit: false }, wasm);
  expect(password.every(byte => byte === 0)).toBe(true);

  for (const [value, code] of [[undefined, PasswordResponses.NEED_PASSWORD], ['wrong', PasswordResponses.INCORRECT_PASSWORD]] as const) {
    const task = await load(protectedPdf, value);
    try {
      await expect(task.promise).rejects.toMatchObject({ code });
    } finally {
      await task.destroy();
    }
  }

  const parsed = await PDFDocument.load(await protectedPdf.arrayBuffer(), { ignoreEncryption: true });
  const encryption = parsed.context.lookup(parsed.context.trailerInfo.Encrypt, PDFDict);
  expect(encryption.lookup(PDFName.of('V'), PDFNumber).asNumber()).toBe(5);
  expect(encryption.lookup(PDFName.of('R'), PDFNumber).asNumber()).toBe(6);
  expect(encryption.lookup(PDFName.of('Length'), PDFNumber).asNumber()).toBe(256);
  const filters = encryption.lookup(PDFName.of('CF'), PDFDict);
  for (const entry of ['StmF', 'StrF']) {
    const name = encryption.lookup(PDFName.of(entry), PDFName);
    expect(filters.lookup(name, PDFDict).lookup(PDFName.of('CFM'), PDFName).decodeText()).toBe('AESV3');
  }
});

it.each([
  { print: false, copy: false, edit: false },
  { print: true, copy: false, edit: false },
  { print: false, copy: true, edit: false },
  { print: false, copy: false, edit: true },
])('applies the viewer permission flags for $print / $copy / $edit', async permissions => {
  const password = '--literal\npässword';
  const protectedPdf = await protectPdf(await fixture('mixed'), encode(password), permissions, wasm);
  const task = await load(protectedPdf, password);
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(4);
    const flags = await doc.getPermissions();
    expect(flags).toContain(PermissionFlag.COPY_FOR_ACCESSIBILITY);
    for (const flag of printing) expect(flags?.has(flag)).toBe(permissions.print);
    expect(flags?.has(PermissionFlag.COPY)).toBe(permissions.copy);
    for (const flag of editing) expect(flags?.has(flag)).toBe(permissions.edit);
  } finally {
    await task.destroy();
  }
});

it('round-trips a 127-byte UTF-8 password and removes encryption from the unlocked copy', async () => {
  const password = `${'🔑'.repeat(30)}é\\"\n  `;
  expect(encode(password)).toHaveLength(127);
  const protectedPdf = await protectPdf(await fixture('mixed'), encode(password), { print: true, copy: true, edit: true }, wasm);

  const opened = await load(protectedPdf, password);
  try {
    expect((await opened.promise).numPages).toBe(4);
  } finally {
    await opened.destroy();
  }

  const key = encode(password);
  const unlocked = await decryptPdf(protectedPdf, key, wasm);
  expect(key.every(byte => byte === 0)).toBe(true);
  const openedWithoutPassword = await load(unlocked);
  try {
    const doc = await openedWithoutPassword.promise;
    expect(doc.numPages).toBe(4);
    expect(await doc.getPermissions()).toBeNull();
    const page = await doc.getPage(3);
    expect((await page.getTextContent()).items).toEqual(expect.arrayContaining([expect.objectContaining({ str: 'Third page' })]));
  } finally {
    await openedWithoutPassword.destroy();
  }
});

it.each([
  { key: encode(''), message: 'Enter a password.' },
  { key: encode('🔑'.repeat(32)), message: 'Use a password of 127 bytes or fewer.' },
  { key: encode('nul\u0000byte'), message: 'Enter a password without null characters.' },
  { key: new Uint8Array([255]), message: 'Enter a valid password.' },
])('validates password bytes before protecting and wipes rejected input', async ({ key, message }) => {
  await expect(protectPdf(await fixture('mixed'), key, { print: true, copy: true, edit: true }, wasm)).rejects.toThrow(message);
  expect(key.every(byte => byte === 0)).toBe(true);
});

it('reports an incorrect password safely and accepts the legacy string password to unlock a fixture', async () => {
  const file = await fixture('encrypted');
  const key = encode('wrong-filekit-test');
  await expect(decryptPdf(file, key, wasm)).rejects.toThrow('The password is incorrect.');
  expect(key.every(byte => byte === 0)).toBe(true);
  const output = await unlockPdf(file, 'filekit-test', wasm);
  const task = await load(output);
  try {
    expect((await task.promise).numPages).toBe(1);
  } finally {
    await task.destroy();
  }
});

it('unlocks an encrypted document that has an empty open password', async () => {
  const encrypted = await rewritePdf(await fixture('mixed'), [
    '--encrypt', '--user-password=', '--owner-password=fixture-owner', '--bits=256', '--modify=none', '--',
  ], wasm);
  const output = await unlockPdf(encrypted, '', wasm);
  const task = await load(output);
  try {
    const doc = await task.promise;
    expect(doc.numPages).toBe(4);
    expect(await doc.getPermissions()).toBeNull();
  } finally {
    await task.destroy();
  }
});

it('rejects an unlock password that begins with the correct password followed by NUL', async () => {
  const key = encode('filekit-test\u0000extra');
  await expect(decryptPdf(await fixture('encrypted'), key, wasm)).rejects.toThrow('The password is incorrect.');
  expect(key.every(byte => byte === 0)).toBe(true);
});
