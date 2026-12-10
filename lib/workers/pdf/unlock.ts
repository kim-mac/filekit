import { versionedAssetPath } from '../../pwa/asset-version.mjs';
import createQpdf, { type QpdfInstance } from '@neslinesli93/qpdf-wasm';
import { isEngineLoadError, loadStaticAsset } from '../../core/engine-loader.mjs';
import { pdfPasswordMaxBytes, type PdfPermissions } from '../../tools/pdf/security';

export type { PdfPermissions } from '../../tools/pdf/security';

type QpdfFiles = Omit<QpdfInstance['FS'], 'readFile'> & {
  init(stdin: undefined, stdout: (byte: number) => void, stderr: (byte: number) => void): void;
  readFile(path: string): Uint8Array<ArrayBuffer>;
  writeFile(path: string, bytes: Uint8Array, options?: { flags: string }): void;
  unlink(path: string): void;
};

const inputPath = '/original/input';
const outputPath = '/output';
const passwordPath = '/password';
const incorrectPassword = `this.program: ${inputPath}: invalid password`;
const encoder = new TextEncoder();
const hexDigits = encoder.encode('0123456789abcdef');

class IncorrectPdfPassword extends Error {
  constructor() {
    super('The password is incorrect.');
  }
}

function writeHex(buffer: Uint8Array, offset: number, value: Uint8Array) {
  for (const byte of value) {
    buffer[offset++] = hexDigits[byte >> 4];
    buffer[offset++] = hexDigits[byte & 15];
  }
}

function passwordArguments(...entries: [option: string, value: Uint8Array][]) {
  const bytes = new Uint8Array(entries.reduce((size, [option, value]) => size + option.length + value.length * 2 + 2, 0));
  let offset = 0;
  for (const [option, value] of entries) {
    const flag = encoder.encode(`${option}=`);
    bytes.set(flag, offset);
    offset += flag.length;
    writeHex(bytes, offset, value);
    offset += value.length * 2;
    bytes[offset++] = 10;
  }
  return bytes;
}

async function runQpdf(file: Blob, args: readonly string[], wasmBinary?: Uint8Array, secretArgs?: Uint8Array): Promise<Blob> {
  let incorrect = false;
  let linePosition = 0;
  const discard = () => {};
  const options = {
    thisProgram: './this.program',
    print: discard,
    printErr: discard,
    quit: (_status: number, error: unknown): never => { throw error; },
    preRun: [(module: QpdfInstance) => {
      (module.FS as QpdfFiles).init(undefined, discard, byte => {
        if (byte === 10) {
          incorrect ||= linePosition === incorrectPassword.length;
          linePosition = 0;
        } else if (linePosition >= 0) {
          linePosition = byte === incorrectPassword.charCodeAt(linePosition) ? linePosition + 1 : -1;
        }
      });
    }],
  };
  try {
    const binary = wasmBinary ?? new Uint8Array(await loadStaticAsset('PDF', new URL(versionedAssetPath('/workers/pdf/qpdf.wasm'), self.location.origin),
      undefined, { read: response => response.arrayBuffer() }));
    // A fresh instance holds the temporary filesystem and any native password copies.
    const runtimeOptions = { ...options, locateFile: () => 'qpdf.wasm', wasmBinary: binary };
    const module = await createQpdf(runtimeOptions) as QpdfInstance & { HEAPU8: Uint8Array };
    const fs = module.FS as QpdfFiles;
    const mountOriginal = 'FileReaderSync' in globalThis;
    fs.mkdir('/original');
    if (mountOriginal) {
      fs.mount(module.WORKERFS, { blobs: [{ name: 'input', data: file }] }, '/original');
    } else {
      const input = new Uint8Array(await file.arrayBuffer());
      fs.writeFile(inputPath, input);
      if (secretArgs) input.fill(0);
    }
    try {
      // QPDF reads credentials from MEMFS, so the passwords stay out of argv.
      if (secretArgs) fs.writeFile(passwordPath, secretArgs);
      const status = module.callMain([...args, inputPath, outputPath]);
      if (incorrect) throw new IncorrectPdfPassword();
      if (status !== 0) throw new Error('QPDF could not rewrite the PDF.');
      const bytes = fs.readFile(outputPath);
      try {
        return new Blob([bytes], { type: 'application/pdf' });
      } finally {
        if (secretArgs) bytes.fill(0);
        fs.unlink(outputPath);
      }
    } finally {
      if (secretArgs) {
        secretArgs.fill(0);
        try {
          fs.writeFile(passwordPath, secretArgs, { flags: 'r+' });
          fs.unlink(passwordPath);
        } finally {
          module.HEAPU8.fill(0);
        }
      }
      if (mountOriginal) fs.unmount('/original');
      else fs.unlink(inputPath);
    }
  } finally {
    secretArgs?.fill(0);
  }
}

export async function rewritePdf(file: Blob, args: readonly string[], wasmBinary?: Uint8Array): Promise<Blob> {
  try {
    return await runQpdf(file, args, wasmBinary);
  } catch (error) {
    if (isEngineLoadError(error)) throw error;
    throw new Error('QPDF could not rewrite the PDF.');
  }
}

function validatePassword(password: Uint8Array) {
  if (!password.length) throw new Error('Enter a password.');
  if (password.length > pdfPasswordMaxBytes) throw new Error(`Use a password of ${pdfPasswordMaxBytes} bytes or fewer.`);
  // QPDF's native password APIs truncate at NUL.
  if (password.includes(0)) throw new Error('Enter a password without null characters.');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(password);
  } catch {
    throw new Error('Enter a valid password.');
  }
}

/** Consumes and clears the password bytes after the operation. */
export async function protectPdf(file: Blob, password: Uint8Array, permissions: PdfPermissions, wasmBinary?: Uint8Array,
  linearize = false) {
  try {
    validatePassword(password);
    const seed = crypto.getRandomValues(new Uint8Array(32));
    const owner = new Uint8Array(seed.length * 2);
    writeHex(owner, 0, seed);
    seed.fill(0);
    const args = passwordArguments(['--user-password', password], ['--owner-password', owner]);
    owner.fill(0);
    password.fill(0);
    try {
      return await runQpdf(file, [
        '--warning-exit-0', ...(linearize ? ['--linearize'] : []), '--password-mode=hex-bytes',
        '--encrypt', `@${passwordPath}`, '--bits=256',
        `--print=${permissions.print ? 'full' : 'none'}`,
        `--extract=${permissions.copy ? 'y' : 'n'}`,
        `--modify=${permissions.edit ? 'all' : 'none'}`, '--',
      ], wasmBinary, args);
    } catch (error) {
      if (isEngineLoadError(error)) throw error;
      throw new Error('Could not protect this PDF. It may be damaged or already encrypted.');
    }
  } finally {
    password.fill(0);
  }
}

/** Consumes and clears any password bytes passed to the worker. */
export async function decryptPdf(file: Blob, password: string | Uint8Array, wasmBinary?: Uint8Array) {
  const bytes = typeof password === 'string' ? encoder.encode(password) : password;
  try {
    if (bytes.includes(0)) throw new IncorrectPdfPassword();
    const args = passwordArguments(['--password', bytes]);
    bytes.fill(0);
    return await runQpdf(file, ['--password-mode=hex-bytes', `@${passwordPath}`, '--warning-exit-0', '--decrypt'], wasmBinary, args);
  } catch (error) {
    if (error instanceof IncorrectPdfPassword || isEngineLoadError(error)) throw error;
    throw new Error('Could not unlock this PDF. It may be damaged or use unsupported encryption.');
  } finally {
    bytes.fill(0);
  }
}

export async function unlockPdf(file: Blob, password: string | Uint8Array, wasmBinary?: Uint8Array) {
  try {
    return await decryptPdf(file, password, wasmBinary);
  } catch (error) {
    if (isEngineLoadError(error)) throw error;
    throw new Error('This PDF opens with its password, but FileKit could not unlock it for editing.');
  }
}

export async function removeUnusedResources(file: Blob) {
  // The pages operation makes QPDF trim inherited/shared resource dictionaries.
  try {
    return await rewritePdf(file, ['--remove-unreferenced-resources=yes', '--pages', '.', '--']);
  } catch (error) {
    if (isEngineLoadError(error)) throw error;
    throw new Error('Could not verify removal of unused PDF resources. The redacted file was not saved.');
  }
}
