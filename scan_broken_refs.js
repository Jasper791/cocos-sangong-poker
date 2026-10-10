/*
 * 全量断链资源扫描: 检查 assets 下所有 prefab/fire 引用的 __uuid__ 是否存在对应 .meta
 * 用法: node scan_broken_refs.js [修复模式]
 *   无参数 = 仅扫描报告
 *   fix   = 对可安全置空的字体断链引用 (_N$font) 执行修复
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, 'assets');
const EXTS = new Set(['.prefab', '.fire', '.scene']);

function walk(dir, out) {
	for (const name of fs.readdirSync(dir)) {
		if (name === '.git' || name === 'library' || name === 'temp') { continue; }
		const p = path.join(dir, name);
		const st = fs.statSync(p);
		if (st.isDirectory()) { walk(p, out); }
		else { out.push(p); }
	}
	return out;
}

const allFiles = walk(ASSETS, []);

/* 0. 收集引擎内置资源 uuid (Creator 安装目录 default-assets), 避免误报 */
const builtinUuids = new Set();
const CREATOR_DIRS = [
	'C:\\ProgramData\\cocos\\editors\\Creator\\2.4.14\\resources\\static\\default-assets',
	'C:\\ProgramData\\cocos\\editors\\Creator\\2.4.14\\resources\\resources',
];
for (const dir of CREATOR_DIRS) {
	if (!fs.existsSync(dir)) { continue; }
	for (const f of walk(dir, [])) {
		if (!f.endsWith('.meta')) { continue; }
		try {
			const meta = JSON.parse(fs.readFileSync(f, 'utf8'));
			if (meta.uuid) { builtinUuids.add(meta.uuid); }
			if (meta.subMetas) {
				for (const k of Object.keys(meta.subMetas)) {
					if (meta.subMetas[k] && meta.subMetas[k].uuid) { builtinUuids.add(meta.subMetas[k].uuid); }
				}
			}
		} catch (e) { /* ignore */ }
	}
}
console.log(`[内置] 引擎内置uuid数=${builtinUuids.size}`);

/* 1. 收集所有 meta 中声明的 uuid (存在的资源) */
const knownUuids = new Set();
for (const f of allFiles) {
	if (!f.endsWith('.meta')) { continue; }
	try {
		const meta = JSON.parse(fs.readFileSync(f, 'utf8'));
		if (meta.uuid) { knownUuids.add(meta.uuid); }
		if (meta.subMetas) {
			for (const k of Object.keys(meta.subMetas)) {
				if (meta.subMetas[k] && meta.subMetas[k].uuid) { knownUuids.add(meta.subMetas[k].uuid); }
			}
		}
	} catch (e) { /* ignore */ }
}

/* 2. 扫描 prefab/fire/scene 中的 __uuid__ 引用 (带组件类型上下文) */
const broken = new Map(); // uuid -> [{file, line, text, type}]
let totalRefs = 0;
let builtinRefs = 0;
for (const f of allFiles) {
	const ext = path.extname(f);
	if (!EXTS.has(ext)) { continue; }
	const lines = fs.readFileSync(f, 'utf8').split('\n');
	for (let i = 0; i < lines.length; i++) {
		const m = lines[i].match(/"__uuid__"\s*:\s*"([0-9a-fA-F-]{36})"/);
		if (!m) { continue; }
		totalRefs++;
		const uuid = m[1];
		if (builtinUuids.has(uuid)) { builtinRefs++; continue; }
		if (!knownUuids.has(uuid)) {
			// 向上找最近的 "__type__": "cc.Xxx" 确定宿主组件
			let type = '?';
			for (let j = i; j >= Math.max(0, i - 30); j--) {
				const t = lines[j].match(/"__type__"\s*:\s*"([^"]+)"/);
				if (t) { type = t[1]; break; }
			}
			if (!broken.has(uuid)) { broken.set(uuid, []); }
			broken.get(uuid).push({ file: f, line: i + 1, text: lines[i].trim(), type });
		}
	}
}

console.log(`[扫描] 文件数=${allFiles.length} 引用总数=${totalRefs} 内置引用=${builtinRefs} 断链uuid数=${broken.size}`);
let report = [];
let brokenFiles = new Set();
for (const [uuid, refs] of broken) {
	const typeCount = {};
	for (const r of refs) { typeCount[r.type] = (typeCount[r.type] || 0) + 1; }
	report.push(`\n断链uuid: ${uuid}  引用${refs.length}处  组件分布=${JSON.stringify(typeCount)}`);
	// 每个文件只列一处, 避免报告过大
	const seenFile = new Set();
	for (const r of refs) {
		const key = r.file;
		report.push(`  [${r.type}] ${path.relative(__dirname, r.file)}:${r.line}${seenFile.has(key) ? ' (更多处略)' : ''}`);
		seenFile.add(key);
		brokenFiles.add(r.file);
	}
}
fs.writeFileSync(path.join(__dirname, 'scan_broken_refs_report.txt'), report.join('\n'), 'utf8');

/* 3. 可选修复: JSON 级精准修复断链引用
 *   - 任意字段值 {__uuid__: 断链} → null (字体/图帧安全置空)
 *   - 字段 _N$font 置空时, 同组件 _isSystemFontUsed 置 true (系统字体兜底)
 */
if (process.argv[2] === 'fix') {
	console.log('\n---------- 开始修复 ----------');
	const brokenUuids = new Set(broken.keys());
	let fixedFiles = 0, fixedRefs = 0;

	function fixValue(obj, key, parent) {
		const v = obj[key];
		if (v && typeof v === 'object' && typeof v.__uuid__ === 'string' && brokenUuids.has(v.__uuid__)) {
			obj[key] = null;
			if (key === '_N$font' && parent && typeof parent === 'object') {
				parent._isSystemFontUsed = true;
			}
			return 1;
		}
		return 0;
	}

	function walkJson(node, parentKey, parent) {
		if (Array.isArray(node)) {
			let n = 0;
			for (let i = 0; i < node.length; i++) {
				const v = node[i];
				if (v && typeof v === 'object') {
					for (const k of Object.keys(v)) { n += fixValue(v, k, node); }
					n += walkJson(v, parentKey, parent);
				}
			}
			return n;
		}
		if (node && typeof node === 'object') {
			let n = 0;
			for (const k of Object.keys(node)) {
				n += fixValue(node, k, node);
				const v = node[k];
				if (v && typeof v === 'object') { n += walkJson(v, k, node); }
			}
			return n;
		}
		return 0;
	}

	for (const f of brokenFiles) {
		try {
			const json = JSON.parse(fs.readFileSync(f, 'utf8'));
			const n = walkJson(json, null, null);
			if (n > 0) {
				fs.writeFileSync(f, JSON.stringify(json, null, 2), 'utf8');
				fixedFiles++;
				fixedRefs += n;
				console.log(`  修复 ${path.relative(__dirname, f)} : ${n}处`);
			}
		} catch (e) {
			console.log(`  跳过 ${path.relative(__dirname, f)} : ${e.message}`);
		}
	}
	console.log(`[修复] 文件数=${fixedFiles} 引用数=${fixedRefs}`);
}

console.log(broken.size === 0 ? 'NO-BROKEN-REF' : 'HAS-BROKEN-REF');
