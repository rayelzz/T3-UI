// 生成可直接双击的单文件。图片与字体由 Vite 内嵌，保留许可证。
import { readFileSync, writeFileSync } from 'node:fs'
const dir = 'dist/client'
const read = (p) => readFileSync(p, 'utf8')
let script = ''
const page = read(dir + '/index.html')
  .replace(
    /<link [^>]*?href="(?:\.\/|\/)(assets\/[^"]+\.css)"[^>]*>/g,
    (_, file) => '<style>' + read(dir + '/' + file) + '</style>'
  )
  .replace(/<script [^>]*?src="(?:\.\/|\/)(assets\/[^"]+\.js)"[^>]*><\/script>/g, (_, file) => {
    script = read(dir + '/' + file).replaceAll('</script', '<\\/script')
    return ''
  })
  .replace('</body>', () => '<script>' + script + '</script>\n</body>')
if (!script || !page.includes('data:font/woff2') || !page.includes('<style>')) throw Error('单文件资源不完整')
writeFileSync(
  dir + '/index.html',
  page + '\n<!--\n' + read('NOTICE.txt').replaceAll('-->', '-- >') + '\n-->\n'
)
