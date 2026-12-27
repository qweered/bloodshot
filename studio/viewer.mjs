// Bundle the published viewer as a single offline HTML document.
// The two meshes and their shared atlas work without fetch() or a server.
import { readFileSync, writeFileSync } from 'node:fs'
const dist = 'sites/aurora-studio/dist/'
const read = (file) => readFileSync(dist + file, 'utf8')
const stills = {}
for (const dir of ['', 'skating/']) {
  for (const name of ['front.png', 'portrait.png']) {
    stills[dir + name] = readFileSync(dist + dir + name).toString('base64')
  }
}
const assets = `
globalThis.embeddedStills={}
for(const [path,base64] of Object.entries(${JSON.stringify(stills)})){
 const png = new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:"image/png"})
 globalThis.embeddedStills[path] = URL.createObjectURL(png)
}`
const scripts = [assets, ...['model.js', 'renderer.js', 'studio.js'].map(read)]
  .map((source) => '<script>' + source.replaceAll('</script>', '<\\/script>') + '</script>')
  .join('\n')
const page = read('index.html')
  .replace(
    /<link rel="stylesheet" href="studio.css"\s*\/>/,
    () => '<style>' + read('studio.css') + '</style>',
  )
  .replace(/^[ \t]*<script [^>]+><\/script>/gm, '')
  .replace('</body>', () => scripts + '\n</body>')
writeFileSync('renders/aurora-studio.html', page)
