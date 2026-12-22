/* 再捞我一下 · 接口封装（全部同源） */

// 服务端要求写操作带这个自定义头：跨站页面无法伪造（会先触发 CORS 预检而被挡）
const CLIENT = '1';

async function req(method, url, body) {
  const opt = { method, headers: { 'X-Fuyan-Client': CLIENT } };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(url, opt);
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (!res.ok || (data && data.ok === false)) {
    // 用户取消系统文件对话框不是错误
    if (data && data.canceled) return data;
    const msg = (data && data.error) || `请求失败 (${res.status})`;
    const err = new Error(msg);
    err.data = data;
    throw err;
  }
  return data;
}

// Capture snapshots now, serialize writes for one course, allow other courses to proceed.
const pending = new Map();
const failed = new Map();
function enqueue(id,method,url,data) {
  const snapshot = JSON.parse(JSON.stringify(data));
  const task = (pending.get(id) || Promise.resolve()).catch(()=>{}).then(()=>req(method,url,snapshot));
  pending.set(id,task);
  task.then(()=>failed.delete(url),error=>{
    failed.set(url,error.message);
    window.dispatchEvent(new CustomEvent('fuyan:save-error',{detail:error.message}));
  }).finally(()=>{if(pending.get(id)===task)pending.delete(id);});
  return task;
}
export async function drain(id) {
  while(id ? pending.has(id) : pending.size)
    await Promise.allSettled(id ? [pending.get(id)] : [...pending.values()]);
  return failed.size===0;
}
export const api = {
  health: () => req('GET', '/api/health'),
  getConfig: () => req('GET', '/api/config'),
  saveConfig: (patch) => enqueue('@config','PUT', '/api/config', patch),
  listArchives: () => req('GET', '/api/archives'),
  getArchive: (id) => req('GET', `/api/archives/${encodeURIComponent(id)}`),
  getQuestions: (id) => req('GET', `/api/archives/${encodeURIComponent(id)}/questions`),
  deleteArchive: (id) => req('DELETE', `/api/archives/${encodeURIComponent(id)}`),
  pickImport: (kind) => req('POST', '/api/archives/pick', { kind }),
  importPath: (p) => req('POST', '/api/archives/import', { path: p }),
  importUrl: (url, expected) => req('POST', '/api/archives/import-url', { url, expected }),
  convertPick: () => req('POST', '/api/convert/pick', {}),
  catalog: () => req('GET', '/api/archives/catalog'),
  exportArchive: (id) => req('POST', `/api/archives/${encodeURIComponent(id)}/export`),
  getNotes: (id) => req('GET', `/api/archives/${encodeURIComponent(id)}/notes`),
  putNotes: (id, items) => enqueue(id,'PUT', `/api/archives/${encodeURIComponent(id)}/notes`, { items }),
  getAiThreads: (id) => req('GET', `/api/archives/${encodeURIComponent(id)}/ai-threads`),
  putAiThreads: (id, items) => enqueue(id,'PUT', `/api/archives/${encodeURIComponent(id)}/ai-threads`, { items }),
  study: async id=>{await drain(id);return (await req('GET','/api/archives/'+encodeURIComponent(id)+'/study')).study;},
  getProgress: async (id) => {await drain(id); return req('GET', `/api/archives/${encodeURIComponent(id)}/progress`);},
  putProgress: (id, patch) => enqueue(id,'PUT', `/api/archives/${encodeURIComponent(id)}/progress`, patch),
  resetProgress: (id, what) => enqueue(id,'POST', `/api/archives/${encodeURIComponent(id)}/reset`, { what }),
  clientLog: (event, data) => req('POST', '/api/client-log', { event, data }),
  dataInfo: () => req('GET', '/api/data/info'),
  dataBackups: () => req('GET', '/api/data/backups'),
  backupNow: () => req('POST', '/api/data/backup', {}),
  restoreBackup: (name) => req('POST', '/api/data/restore', { name }),
  cleanupConverted: () => req('POST', '/api/data/cleanup', { what: 'converted' }),
  aiTest: () => req('POST', '/api/ai/test'),
  appUpdate: () => req('GET', '/api/app/update'),
  appUpdateStatus: () => req('GET', '/api/app/update/status'),
  appUpdateDownload: (version) => req('POST', '/api/app/update/download', { version }),
  appUpdateInstall: () => req('POST', '/api/app/update/install', {}),
  reveal: (p) => req('POST', '/api/reveal', { path: p }),
  quit: () => req('POST', '/api/quit', {}),
  openExternal: (url) => req('POST', '/api/open-external', { url }),
};

/** DeepSeek 流式问答：onDelta(text), 返回完整文本 */
export async function aiChat({ archiveId, sectionTitle, quote, mode, messages }, { onDelta, signal } = {}) {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fuyan-Client': CLIENT },
    body: JSON.stringify({ archiveId, sectionTitle, quote, mode, messages }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error('AI 请求失败 (' + res.status + ')');
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buf = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop();
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      let obj;
      try { obj = JSON.parse(line.slice(5).trim()); } catch (_) { continue; }
      if (obj.type === 'delta') {
        full += obj.text;
        onDelta && onDelta(obj.text, full);
      } else if (obj.type === 'error') {
        throw new Error(obj.message || 'AI 出错');
      } else if (obj.type === 'done') {
        if (obj.text && !full) full = obj.text;
      }
    }
  }
  return full;
}
