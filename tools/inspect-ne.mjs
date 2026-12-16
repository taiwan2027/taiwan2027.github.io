import { readDbf } from "./shapefile.mjs";
const dir = process.argv[2];
const rows = readDbf(dir + "/ne_10m_admin_1_states_provinces.dbf");
console.log("records", rows.length, Object.keys(rows[0]).join(","));
const want = new Set(process.argv.slice(3));
const byAdmin = {};
rows.forEach((r, i) => { (byAdmin[r.admin] ??= []).push(i); });
for (const a of want) {
  console.log("\n##", a, byAdmin[a]?.length);
  for (const i of byAdmin[a] ?? []) { const r = rows[i]; console.log(i, r.iso_3166_2, "|", r.name, "|", r.name_zh, "|", r.name_zht, "|", r.type_en, "|", r.region); }
}
