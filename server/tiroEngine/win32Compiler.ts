import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BIN_DIR = path.join(os.tmpdir(), 'tiro_bin');
const ZIG_DIR = path.join(BIN_DIR, 'zig_dist');
const ZIG_BIN = path.join(ZIG_DIR, 'zig');

let zigBootstrapPromise: Promise<string | null> | null = null;

function runExec(
  cmd: string,
  args: string[],
  cwd: string,
  timeoutMs = 90_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < 32_000) stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      if (stderr.length < 32_000) stderr += d.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr });
    });
  });
}

export async function ensureZigCrossCompiler(): Promise<string | null> {
  if (fs.existsSync(ZIG_BIN)) {
    try {
      const st = fs.statSync(ZIG_BIN);
      if (st.size > 10_000_000) return ZIG_BIN;
    } catch {
      // re-bootstrap
    }
  }
  if (zigBootstrapPromise) return zigBootstrapPromise;

  zigBootstrapPromise = (async () => {
    try {
      fs.mkdirSync(ZIG_DIR, { recursive: true });
      const dlUrl = 'https://ziglang.org/download/0.14.0/zig-linux-x86_64-0.14.0.tar.xz';
      const resp = await fetch(dlUrl, {
        headers: { 'User-Agent': 'STAR-VICE-TIRO-Engine' },
        signal: AbortSignal.timeout(90_000),
      });
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 20_000_000) return null;

      const tmpTar = path.join(BIN_DIR, `zig_${process.pid}.tar.xz`);
      fs.writeFileSync(tmpTar, buf);

      const pyScript = `
import tarfile, os
with tarfile.open(${JSON.stringify(tmpTar)}, 'r:xz') as tf:
    for m in tf.getmembers():
        parts = m.name.split('/', 1)
        if len(parts) > 1 and parts[1]:
            m.name = parts[1]
            tf.extract(m, ${JSON.stringify(ZIG_DIR)})
`;
      const extractRes = await runExec('python3', ['-c', pyScript], BIN_DIR, 60_000);
      fs.rmSync(tmpTar, { force: true });

      if (extractRes.code === 0 && fs.existsSync(ZIG_BIN)) {
        fs.chmodSync(ZIG_BIN, 0o755);
        return ZIG_BIN;
      }
      return null;
    } catch {
      return null;
    } finally {
      zigBootstrapPromise = null;
    }
  })();

  return zigBootstrapPromise;
}

export function isValidWindowsPe64(buf: Buffer): boolean {
  if (!buf || buf.length < 256) return false;
  // 'MZ' DOS header
  if (buf[0] !== 0x4d || buf[1] !== 0x5a) return false;
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset <= 0 || peOffset + 6 >= buf.length) return false;
  // 'PE\0\0'
  if (
    buf[peOffset] !== 0x50 ||
    buf[peOffset + 1] !== 0x45 ||
    buf[peOffset + 2] !== 0x00 ||
    buf[peOffset + 3] !== 0x00
  ) {
    return false;
  }
  const machine = buf.readUInt16LE(peOffset + 4);
  return machine === 0x8664; // IMAGE_FILE_MACHINE_AMD64
}

export async function compileWin32OpenGlExe(params: {
  sourceFiles: Array<{ path: string; content: string }>;
  entryCppPath: string;
  exeFilename: string;
}): Promise<{
  ok: boolean;
  exeBuffer?: Buffer;
  exeFilename: string;
  compilerError?: string;
}> {
  const zigBin = await ensureZigCrossCompiler();
  if (!zigBin) {
    return {
      ok: false,
      exeFilename: params.exeFilename,
      compilerError: 'تعذر تجهيز المترجم الأصلي لصناعة ملفات exe.',
    };
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro_exe_build_'));
  try {
    for (const f of params.sourceFiles) {
      const fullPath = path.resolve(workDir, f.path);
      if (!fullPath.startsWith(workDir)) continue;
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, f.content, 'utf8');
    }

    const cleanExeName = params.exeFilename.endsWith('.exe')
      ? params.exeFilename
      : `${params.exeFilename}.exe`;
    const outPath = path.join(workDir, cleanExeName);
    const entryFull = path.resolve(workDir, params.entryCppPath);

    const compileRes = await runExec(
      zigBin,
      [
        'c++',
        '-target',
        'x86_64-windows-gnu',
        '-std=c++17',
        '-O2',
        '-static',
        '-Wl,--subsystem,windows',
        '-Isrc',
        entryFull,
        '-o',
        outPath,
        '-lopengl32',
        '-lgdi32',
        '-luser32',
        '-lwinmm',
      ],
      workDir,
      90_000
    );

    if (compileRes.code !== 0 || !fs.existsSync(outPath)) {
      return {
        ok: false,
        exeFilename: cleanExeName,
        compilerError: (compileRes.stderr || compileRes.stdout || 'Compile error').slice(0, 2500),
      };
    }

    const exeBuffer = fs.readFileSync(outPath);
    if (!isValidWindowsPe64(exeBuffer)) {
      return {
        ok: false,
        exeFilename: cleanExeName,
        compilerError: 'Generated file failed PE32+ x86-64 verification.',
      };
    }

    return {
      ok: true,
      exeBuffer,
      exeFilename: cleanExeName,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
