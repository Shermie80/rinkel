// Genera el instalador fuera del proyecto y copia solo el resultado a release/.
//
// Motivo: VS Code (y otros programas basados en Electron) abren los archivos .asar que aparecen
// dentro del workspace y los dejan bloqueados, lo que hace fallar a electron-builder con EBUSY.
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(os.tmpdir(), 'rinkel-build');
const release = path.join(root, 'release');

fs.rmSync(out, { recursive: true, force: true });
execSync(`npx electron-builder --win "-c.directories.output=${out}"`, { cwd: root, stdio: 'inherit' });

fs.mkdirSync(release, { recursive: true });
const artifacts = fs.readdirSync(out).filter((f) => /\.(exe|blockmap)$/i.test(f) || f === 'latest.yml');
for (const f of artifacts) {
  fs.copyFileSync(path.join(out, f), path.join(release, f));
  const mb = (fs.statSync(path.join(release, f)).size / 1024 / 1024).toFixed(1);
  console.log(`  → release/${f} (${mb} MB)`);
}
