/* DWG to DXF through the ODA File Converter */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { config } from './config.mjs';
import { readRaw, send } from './http-utils.mjs';

/* ---------------- DWG -> DXF through the ODA File Converter ---------------- */
export function findOda() {
  if (config.odaConverter && fs.existsSync(config.odaConverter)) return config.odaConverter;
  const roots = ['C:\\Program Files\\ODA', 'C:\\Program Files (x86)\\ODA'];
  for (const r of roots) { try { for (const d of fs.readdirSync(r).sort().reverse()) { const f = path.join(r, d, 'ODAFileConverter.exe'); if (fs.existsSync(f)) return f; } } catch (e) {} }
  for (const f of ['/usr/bin/ODAFileConverter', '/usr/local/bin/ODAFileConverter', '/Applications/ODAFileConverter.app/Contents/MacOS/ODAFileConverter']) if (fs.existsSync(f)) return f;
  return null;
}
export async function convertDwg(req, res) {
  const exe = findOda();
  if (!exe) return send(res, 501, { error: 'Converting DWG needs the free ODA File Converter (opendesign.com, "ODA File Converter"). Install it and try again, or save the drawing as DXF in AutoCAD (Save As > DXF).' });
  let buf; try { buf = await readRaw(req, 150 * 1024 * 1024); } catch (e) { return send(res, 413, { error: e.message }); }
  if (buf.subarray(0, 4).toString() !== 'AC10') return send(res, 400, { error: 'That file is not a DWG drawing' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaitwin-dwg-')), inDir = path.join(tmp, 'in'), outDir = path.join(tmp, 'out');
  fs.mkdirSync(inDir); fs.mkdirSync(outDir); fs.writeFileSync(path.join(inDir, 'drawing.dwg'), buf);
  const cleanup = () => fs.rm(tmp, { recursive: true, force: true }, () => {});
  // ODAFileConverter <input folder> <output folder> <version> <DXF|DWG> <recurse 0|1> <audit 0|1> [filter]
  execFile(exe, [inDir, outDir, 'ACAD2018', 'DXF', '0', '1', '*.DWG'], { timeout: 180000, windowsHide: true }, err => {
    const out = path.join(outDir, 'drawing.dxf');
    if (!fs.existsSync(out)) { cleanup(); return send(res, 500, { error: 'The converter did not produce a DXF' + (err ? ': ' + err.message : '') }); }
    const text = fs.readFileSync(out); cleanup(); send(res, 200, text, 'text/plain; charset=utf-8');
  });
}
