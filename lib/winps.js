'use strict';

/**
 * 平台能力桥：文件选择 / zip 压缩解压 / Windows 更新脚本。
 * macOS 用 osascript + ditto；Windows 用 PowerShell（tools/ps/*.ps1）。
 * 两个实现导出同一组函数，server.js 不需要关心平台。
 */
module.exports = process.platform === 'win32'
  ? require('./winps-win32')
  : require('./winps-darwin');
