// 打包：检查清单与构建产物，产出 out/<id>-<version>.zip（根目录是 manifest.json 与 dist/）。
// 检查项与主控安装时一致：入口页要保留 <!--ds:inject--> 与 </body>；单文件 ≤ 8 MiB、总文件数 ≤ 5000、压缩包 ≤ 50 MB。
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const fail = (msg) => { console.error(`打包失败：${msg}`); process.exit(1); };

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
if (manifest.type !== "theme") fail("manifest.json 的 type 必须是 theme");
if (!/^[a-z][a-z0-9-]{1,39}$/.test(manifest.id || "")) fail("id 只能用小写字母、数字和连字符，以字母开头，2–40 位");
if (manifest.id.startsWith("dstatus-")) fail("dstatus- 前缀留给官方包，换一个 id");
if (!/^\d+\.\d+\.\d+/.test(manifest.version || "")) fail("version 要写成 1.2.3 这样的版本号");
if (!manifest.theme || manifest.theme.schema !== 2) fail("theme.schema 必须是 2");
const entry = manifest.theme.entry || "dist/index.html";
const entryFile = path.join(root, entry);
if (!fs.existsSync(entryFile)) fail(`找不到入口页 ${entry}，先 npm run build`);
const html = fs.readFileSync(entryFile, "utf8");
if (!html.includes("<!--ds:inject-->") || !html.includes("</body>")) fail(`入口页 ${entry} 必须保留 <!--ds:inject--> 与 </body>`);
if (/\/_theme-sdk\//.test(html)) fail("构建产物里不要引用 /_theme-sdk/（主控出页时自己注入 SDK）");

const MAX_FILE = 8 * 1024 * 1024;
let count = 0;
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.name.startsWith(".")) fail(`不要把隐藏文件打进包：${path.relative(root, full)}`);
    if (e.isDirectory()) walk(full);
    else {
      count++;
      if (fs.statSync(full).size > MAX_FILE) fail(`${path.relative(root, full)} 超过 8 MiB`);
    }
  }
};
walk(path.dirname(entryFile));
if (count > 5000) fail("文件超过 5000 个");

const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });
const zip = path.join(outDir, `${manifest.id}-${manifest.version}.zip`);
fs.rmSync(zip, { force: true });
try {
  execFileSync("zip", ["-r", "-X", "-q", zip, "manifest.json", path.relative(root, path.dirname(entryFile))], { cwd: root, stdio: "inherit" });
} catch {
  try {
    const relDist = path.relative(root, path.dirname(entryFile));
    const py = `
import os, sys, zipfile
zip_path, rel_dist = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    zf.write("manifest.json", "manifest.json")
    for dp, _, fns in os.walk(rel_dist):
        for fn in sorted(fns):
            full = os.path.join(dp, fn)
            zf.write(full, os.path.relpath(full, "."))
`;
    execFileSync("python3", ["-c", py, zip, relDist], { cwd: root, stdio: "inherit" });
  } catch {
    fail("调用 zip 或 python3 zipfile 打包失败");
  }
}
const size = fs.statSync(zip).size;
if (size > 50 * 1024 * 1024) fail("压缩包超过 50 MB");
console.log(`已打包：${path.relative(root, zip)}（${(size / 1024).toFixed(1)} KB，${count} 个文件）`);
console.log("安装：后台「插件」页 › 上传自制主题，选这个 zip；点「预览」只给自己看，确认后再「启用」");
