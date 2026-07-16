// 把 VibeRD 打包成单一 Windows .exe 的构建脚本
// 用法: node scripts/build-sea.mjs
// 依赖已安装: esbuild, postject (devDeps)
import { build } from 'esbuild';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const release = path.join(root, 'release');
const bin = path.join(release, 'VibeRD.exe');
const nm = path.join(root, 'node_modules', '.bin');
const binPath = (name) => { const p = path.join(nm, name + (process.platform === 'win32' ? '.cmd' : '')); return p; };

fs.mkdirSync(release, { recursive: true });

console.log('[1/4] esbuild bundle server.js (保留 console.log 不被 tree-shake...)');
// 关键:esbuild 默认把 console.log 视为 pure function 会 tree-shake 掉,
// 通过 logOverride 把 console.log 标记为 "不纯" 以保留
await build({
  entryPoints: [path.join(root, 'server.js')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: path.join(root, 'sea-bundled.js'),
  logLevel: 'warning',
  logOverride: { 'console.log': 'info' },
}).catch((e) => { console.error('esbuild failed:', e); process.exit(1); });

console.log('[2/4] 生成 SEA blob(嵌入 public/ 资源)...');
// 扫描 public/ 目录,动态生成 assets 映射
const publicDir = path.join(root, 'public');
const assets = {};
for (const f of fs.readdirSync(publicDir)) {
  assets[f] = path.join('public', f);  // key=文件名, value=相对路径
}
fs.writeFileSync(path.join(root, 'sea-config.json'), JSON.stringify({
  main: 'sea-bundled.js',
  output: 'blob-prelude.jss',
  disableExperimentalSEAWarning: true,
  useCodeCache: true,
  assets,  // 嵌入静态资源
}, null, 2));
console.log(`   嵌入 ${Object.keys(assets).length} 个静态文件: ${Object.keys(assets).join(', ')}`);
execFileSync('node', ['--experimental-sea-config', path.join(root, 'sea-config.json')], { stdio: 'inherit' });

console.log('[3/4] 复制 node.exe 并注入 blob...');
const nodeExe = process.execPath;
const rawExe = path.join(root, 'VibeRD_raw.exe');
fs.copyFileSync(nodeExe, rawExe);
const r = spawnSync(binPath('postject'), [rawExe, 'NODE_SEA_BLOB', path.join(root, 'blob-prelude.jss'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'], { stdio: 'inherit', shell: true });
if (r.status !== 0) { console.error('postject failed'); process.exit(1); }

console.log('[4/4] 拷贝 release 资源(config.json / roster.json)...');
fs.copyFileSync(rawExe, bin);
for (const f of ['config.json', 'roster.json']) {
  fs.copyFileSync(path.join(root, f), path.join(release, f));
}
// public/ 已嵌入 exe,不再拷贝到 release

console.log(`\n✅ 打包完成: ${bin}`);
console.log(`   文件大小: ${(fs.statSync(bin).size / 1024 / 1024).toFixed(1)} MB`);
console.log(`   双击 VibeRD.exe 即可运行`);
