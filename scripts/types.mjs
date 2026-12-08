// 把 SDK 类型声明跟随主控：从 ${DSTATUS_TARGET}/_theme-sdk/v0.d.ts 拉取，写入 src/dstatus-theme.d.ts。
// 失败（连不上、非 200、内容不像声明）会说明原因并保留原文件，不会覆盖。
// 用法：npm run types            （默认 http://localhost:5555）
//       DSTATUS_TARGET=http://某主控:端口 npm run types
import fs from "node:fs";
import path from "node:path";

const target = (process.env.DSTATUS_TARGET || "http://localhost:5555").replace(/\/$/, "");
const url = `${target}/_theme-sdk/v0.d.ts`;
const file = path.join(process.cwd(), "src", "dstatus-theme.d.ts");
const fail = (msg) => { console.error(`✗ 更新类型失败：${msg}\n  原文件 ${path.relative(process.cwd(), file)} 未改动。`); process.exit(1); };

let res;
try {
  res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
} catch (e) {
  fail(`连不上 ${target}（${e.cause?.code || e.message}）。主控没启动，或 DSTATUS_TARGET 写错了？`);
}
if (!res.ok) fail(`${url} 返回 HTTP ${res.status}。这个主控可能不是 SDK 0.4 以上的版本。`);
const body = await res.text();
if (!/export (interface|type) /.test(body) || /<html/i.test(body.slice(0, 500))) fail(`${url} 返回的不是类型声明（前 80 字：${body.slice(0, 80).replace(/\s+/g, " ")}）。`);

const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
if (old === body) console.log(`类型已是最新（${body.split("\n").length} 行），没有变化。`);
else { fs.writeFileSync(file, body); console.log(`已更新 ${path.relative(process.cwd(), file)}：${old.split("\n").length} → ${body.split("\n").length} 行（来源 ${url}）。`); }
