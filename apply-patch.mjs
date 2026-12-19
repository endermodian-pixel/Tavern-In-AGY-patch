#!/usr/bin/env node
/**
 * TavernInAGY 补丁应用脚本（适用于 v0.10.0 及上游 main）
 *
 * 用法：
 *   node apply-patch.mjs [Tavern-In-AGY源码目录] [--build] [--install]
 *   node apply-patch.mjs [Tavern-In-AGY源码目录] --revert
 *
 * 说明：
 *   - 补丁以标准 unified diff 形式放在 patches/ 目录，依赖系统里的 git（或 Linux/macOS 的 patch）。
 *   - --build   应用后执行 npm run build
 *   - --install 构建后安装到 Antigravity 插件目录（node scripts/install-plugin.mjs --skip-build）
 *   - --revert  反向应用补丁，还原源码
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PATCH_FILE = path.join(__dirname, 'patches', 'tavern-in-agy-v0.10.0-mvu-3p.patch');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const positional = args.filter((a) => !a.startsWith('--'));

function resolveRepoDir() {
  const candidates = [
    positional[0] ? path.resolve(positional[0]) : null,
    process.cwd(),
    path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'Tavern-In-AGY'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'ui', 'sandbox-shim.ts')) &&
      fs.existsSync(path.join(dir, 'src', 'agy', 'mcp-server.ts'))
    ) {
      return dir;
    }
  }
  console.error('❌ 未找到 Tavern-In-AGY 源码目录，请在参数中指定路径，例如：');
  console.error('   node apply-patch.mjs "C:\\path\\to\\Tavern-In-AGY" --build --install');
  process.exit(1);
}

if (!fs.existsSync(PATCH_FILE)) {
  console.error(`❌ 找不到补丁文件：${PATCH_FILE}`);
  process.exit(1);
}

const repoDir = resolveRepoDir();
const isWin = process.platform === 'win32';

function run(cmd, cmdArgs, options = {}) {
  return spawnSync(cmd, cmdArgs, { cwd: repoDir, stdio: 'inherit', ...options });
}
function probe(cmd, cmdArgs) {
  return spawnSync(cmd, cmdArgs, { cwd: repoDir, stdio: 'ignore' });
}

const hasGit = probe('git', ['--version']).status === 0;
const hasPatch = !hasGit && probe('patch', ['--version']).status === 0;

if (!hasGit && !hasPatch) {
  console.error('❌ 未检测到 git 或 patch 命令，请先安装 Git 再运行本脚本。');
  process.exit(1);
}

function gitApply(checkArgs) {
  return run('git', ['apply', ...checkArgs, PATCH_FILE]);
}
function gitApplyQuiet(checkArgs) {
  return spawnSync('git', ['apply', ...checkArgs, PATCH_FILE], { cwd: repoDir, stdio: 'ignore' });
}

function isApplied() {
  if (hasGit) return gitApplyQuiet(['--reverse', '--check']).status === 0;
  const r = spawnSync('patch', ['-p1', '--dry-run', '--reverse', '-i', PATCH_FILE], { cwd: repoDir, stdio: 'ignore' });
  return r.status === 0;
}

function canApplyForward() {
  if (hasGit) return gitApplyQuiet(['--check']).status === 0;
  const r = spawnSync('patch', ['-p1', '--dry-run', '-i', PATCH_FILE], { cwd: repoDir, stdio: 'ignore' });
  return r.status === 0;
}

function applyForward() {
  if (hasGit) return gitApply([]).status === 0;
  return run('patch', ['-p1', '-i', PATCH_FILE]).status === 0;
}

function applyReverse() {
  if (hasGit) return gitApply(['--reverse']).status === 0;
  return run('patch', ['-p1', '--reverse', '-i', PATCH_FILE]).status === 0;
}

console.log(`TavernInAGY 补丁目标目录：${repoDir}`);

if (flags.has('--revert')) {
  if (!isApplied()) {
    console.log('ℹ 当前源码未检测到已应用的补丁（或已被修改），无需回滚。');
    process.exit(0);
  }
  console.log('正在回滚补丁...');
  if (!applyReverse()) {
    console.error('❌ 回滚失败，请检查源码是否有未提交的冲突修改。');
    process.exit(1);
  }
  console.log('✅ 已回滚补丁。');
  process.exit(0);
}

if (isApplied()) {
  console.log('ℹ 补丁已经应用过，跳过重复应用。');
} else {
  if (!canApplyForward()) {
    console.error('❌ 补丁无法干净地应用到此源码目录。');
    console.error('   本补丁面向 TavernInAGY v0.10.0 及上游 main（b268809）。');
    console.error('   请确认源码版本匹配，且没有冲突的本地修改。');
    process.exit(1);
  }
  console.log('正在应用补丁...');
  if (!applyForward()) {
    console.error('❌ 应用补丁失败。');
    process.exit(1);
  }
  console.log('✅ 补丁已应用到源码。');
}

const needBuild = flags.has('--build') || flags.has('--install');
if (needBuild) {
  console.log('\n正在构建（npm run build）...');
  const npm = isWin ? 'npm.cmd' : 'npm';
  const build = run(npm, ['run', 'build'], { shell: isWin });
  if (build.status !== 0) {
    console.error('❌ 构建失败。');
    process.exit(1);
  }
  console.log('✅ 构建完成。');
}

if (flags.has('--install')) {
  console.log('\n正在安装到 Antigravity 插件目录...');
  const inst = run(process.execPath, ['scripts/install-plugin.mjs', '--skip-build']);
  if (inst.status !== 0) {
    console.error('❌ 安装失败。');
    process.exit(1);
  }
  console.log('✅ 安装完成。');
}

console.log('\n生效步骤：');
console.log('  1. 在 Antigravity 中关闭右侧 TavernInAGY 侧边栏标签页（×）；');
console.log('  2. 在 MCP Servers 设置中重启 tavern-in-agy（或重启 AGY 窗口）；');
console.log('  3. 重新打开侧边栏即可。');
