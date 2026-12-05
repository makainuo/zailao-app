/**
 * 再捞我一下 · macOS 能力桥（替换 lib/winps.js）
 *
 * 原版 lib/winps.js 用 Windows PowerShell 做：
 *   - 系统文件/文件夹选择对话框
 *   - zip 压缩 / 解压
 *   - 软件更新（只有 Windows 用）
 *
 * 这个版本在 macOS 上用 osascript + ditto 实现同样的四个导出函数，
 * 让阅读、刷题、导入存档、导出存档在 Mac 上都能用。
 *
 * 安装：由 zailao/mac/install.sh 自动覆盖到 <app>/lib/winps.js。
 */
'use strict';

const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const OSASCRIPT = '/usr/bin/osascript';
const DITTO = '/usr/bin/ditto';

function run(file, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, {
      timeout: opts.timeout || 300000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error((stderr || err.message || '').trim() || `${file} 调用失败`);
        e.stdout = stdout;
        return reject(e);
      }
      resolve((stdout || '').trim());
    });
  });
}

function appleString(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

async function runAppleScript(script) {
  return run(OSASCRIPT, ['-e', script]);
}

/** 返回用户选择的文件夹绝对路径；取消返回 '' */
async function pickFolder(title) {
  try {
    const script = `POSIX path of (choose folder with prompt "${appleString(title || '选择文件夹')}")`;
    return await runAppleScript(script);
  } catch (_) {
    return '';
  }
}

/**
 * 返回用户选择的文件绝对路径；取消返回 ''。
 * Windows 的过滤串（"名称 (*.zip;*.fuyan)|*.zip;*.fuyan|..."）在 macOS 上
 * 不作为 UTI 过滤，直接让用户选文件；调用方本来也只关心返回路径。
 */
async function pickFile(title, _filter) {
  try {
    const script = `POSIX path of (choose file with prompt "${appleString(title || '选择文件')}")`;
    return await runAppleScript(script);
  } catch (_) {
    return '';
  }
}

/** 解压 zip 到 dest（保留目录结构；ditto 对中文文件名友好） */
async function expandZip(zip, dest) {
  fs.mkdirSync(dest, { recursive: true });
  await run(DITTO, ['-x', '-k', zip, dest], { timeout: 300000 });
  return dest;
}

/** 把 src 目录的内容压成 zip（不包含 src 这一层，和 Windows Compress-Archive -Path "$Src\*" 一致） */
async function compressDir(src, zip) {
  fs.mkdirSync(path.dirname(zip), { recursive: true });
  try { fs.unlinkSync(zip); } catch (_) {}
  await run(DITTO, ['-c', '-k', '--sequesterRsrc', src, zip], { timeout: 300000 });
  return zip;
}

/** 原版给 Windows 更新流程用；macOS 不支持自更新，明确报错而不是静默失败 */
async function runPS(script) {
  throw new Error(`macOS 不支持 PowerShell 更新流程（${script}）；请用 GitHub Releases 手动更新`);
}

module.exports = { pickFolder, pickFile, expandZip, compressDir, runPS };
