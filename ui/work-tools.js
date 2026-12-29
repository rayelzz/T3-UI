import { valid, leaf, parent, ask, output } from './actions.js'
import { flash } from './common.js'

// 只补 T3 暂未暴露的文件操作。参数经原有的独立终端传递，复制与移动一律不覆盖。
const script = String.raw`import os,sys,stat,json,subprocess,shutil,base64,ctypes,errno
root,(op,paths,dest),token=json.loads(os.environ['RCODE_TASK'])
def local(path):
    if not path or any(p in ('','.','..','.git') for p in path.split('/')):raise ValueError()
    if os.path.realpath(path)!=os.path.abspath(path):raise ValueError()
    return path
def run():
    if not os.path.samefile(root,'.'):raise ValueError()
    if op=='meta':
        data={}
        for p in paths:
            try:
                st=os.lstat(local(p))
                data[p]=[st.st_size,st.st_mtime]
            except (OSError,ValueError):pass
        return data
    if op=='compare':
        a,b=map(local,paths)
        if not all(os.path.isfile(p) and os.stat(p).st_size<=2000000 for p in (a,b)):raise ValueError()
        out=subprocess.run(['diff','-u','--',a,b],capture_output=True,timeout=8)
        if out.returncode>1:raise ValueError()
        return out.stdout.decode('utf-8','replace')[:12000]
    directory=local(dest) if dest else '.'
    if not os.path.isdir(directory):raise ValueError()
    pairs=[]
    for p in paths:
        if op=='import':
            if not os.path.isabs(p) or os.path.islink(p):raise ValueError()
        else:local(p)
        if not (os.path.isfile(p) or os.path.isdir(p)):raise ValueError()
        if os.path.basename(p) in ('.git','.','..',''):raise ValueError()
        new=os.path.join(directory,os.path.basename(p))
        if os.path.lexists(new) or any(new==x[1] for x in pairs):raise FileExistsError()
        if os.path.commonpath([os.path.realpath(p),os.path.realpath(new)])==os.path.realpath(p):raise ValueError()
        pairs.append((p,new))
    for p,new in pairs:
        if op=='move':
            lib=ctypes.CDLL(None,use_errno=True)
            fn,flag=(lib.renameatx_np,4) if sys.platform=='darwin' else (lib.renameat2,1)
            fd=os.open('.',os.O_RDONLY|os.O_DIRECTORY)
            try:
                if fn(fd,os.fsencode(p),fd,os.fsencode(new),flag):raise OSError(ctypes.get_errno(),'move')
            finally:os.close(fd)
        elif op in ('copy','import'):
            if os.path.isdir(p):shutil.copytree(p,new,symlinks=True)
            else:
                with open(p,'rb') as src,open(new,'xb') as dst:shutil.copyfileobj(src,dst)
                shutil.copymode(p,new)
        else:raise ValueError()
    return True
try: result={'value':run()}
except FileExistsError: result={'error':'目标位置已有同名文件，未覆盖'}
except (ValueError,OSError,AttributeError,subprocess.SubprocessError):result={'error':'操作未完成，请核对路径、权限、符号链接和已处理的文件'}
print(token+':'+base64.b64encode(json.dumps(result).encode()).decode()+':',flush=True)`

export async function task(api, ctx, code, args, signal) {
  if (JSON.stringify(args).length > 7900) throw Error('选择的路径过多，请分批操作')
  const result = JSON.parse(atob(await api.run(ctx, code, args, signal, 60000)))
  if (result.error) throw Error(result.error)
  return result.value
}
export const fileTask = (api, ctx, op, paths, dir, signal) => task(api, ctx, script, [op, paths, dir], signal)

export async function promptText(api, ctx, items, signal) {
  const files = new Set(),
    body = []
  let count = 0,
    skipped = 0,
    bytes = 0
  async function collect(path, folder) {
    if (!valid(path) || ++count > 300 || files.size >= 50)
      throw Error('选择的范围过大，请选择更小的目录（最多 50 个文件）')
    if (!folder) {
      files.add(path)
      return
    }
    const data = await api.list(ctx, path, signal)
    if (data.truncated) throw Error('目录未完整加载，请缩小范围')
    for (const e of data.entries)
      if (parent(e.path) === path && !e.ignored && leaf(e.path) !== '.git')
        await collect(e.path, e.kind === 'directory')
  }
  for (const [path, folder] of items) await collect(path, folder)
  for (const path of files) {
    let file
    try {
      file = await api.textFile(ctx, path, signal)
    } catch {
      if (signal.aborted) return
      skipped++
      continue
    }
    if (file.truncated || typeof file.contents !== 'string') {
      skipped++
      continue
    }
    bytes += file.contents.length
    if (bytes > 400000) throw Error('文本超过 40 万字，请减少选择范围')
    const fence = String.fromCharCode(96).repeat(
      1 + Math.max(2, ...(file.contents.match(/\x60+/g) || []).map((s) => s.length))
    )
    body.push('### ' + path + '\n\n' + fence + '\n' + file.contents + '\n' + fence)
  }
  if (!body.length) throw Error('没有可复制的文本文件')
  if (!api.currentContext(ctx) || signal.aborted) return
  await navigator.clipboard.writeText(body.join('\n\n'))
  flash('已复制 ' + body.length + ' 个文件的内容' + (skipped ? '，跳过 ' + skipped + ' 项' : ''))
}
export async function copyImage(actions) {
  const img = await createImageBitmap(await (await fetch(await actions.imageUrl())).blob())
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  canvas.getContext('2d').drawImage(img, 0, 0)
  img.close()
  const blob = await new Promise((r) => canvas.toBlob(r))
  if (!blob) throw Error('图片无法复制')
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  flash('图片已复制')
}

export function treeTools(api, list, current, refresh) {
  const selection = new Set()
  let pivot, clipboard, drag, hover
  const selected = (row) =>
    row?.classList.contains('rc-node') && selection.has(row?.dataset.path)
      ? Array.from(list.querySelectorAll('.rc-node')).filter((n) => selection.has(n.dataset.path))
      : [row]
  const items = (row) => selected(row).map((r) => [r.dataset.path, r.dataset.rc === 'folder'])
  function paint() {
    for (const r of list.querySelectorAll('.rc-node'))
      r.toggleAttribute('data-chosen', selection.has(r.dataset.path))
  }
  function clear() {
    selection.clear()
    pivot = drag = clipboard = null
    paint()
  }
  function selectAll() {
    selection.clear()
    for (const r of list.querySelectorAll('.rc-node')) selection.add(r.dataset.path)
    paint()
  }
  function select(row, e) {
    const path = row.dataset.path
    if (e.shiftKey && pivot) {
      const paths = [...list.querySelectorAll('.rc-node')].map((n) => n.dataset.path)
      const a = paths.indexOf(pivot),
        b = paths.indexOf(path)
      if (a >= 0 && b >= 0) {
        if (!e.metaKey && !e.ctrlKey) selection.clear()
        for (const p of paths.slice(Math.min(a, b), Math.max(a, b) + 1)) selection.add(p)
        paint()
        return true
      }
    }
    if (!e.metaKey && !e.ctrlKey) selection.clear()
    pivot = path
    if (selection.has(path)) selection.delete(path)
    else selection.add(path)
    paint()
    return e.shiftKey || e.metaKey || e.ctrlKey
  }
  const pick = (row, move) => {
    clipboard = { paths: items(row).map((x) => x[0]), move }
    flash((move ? '已剪切 ' : '已复制 ') + clipboard.paths.length + ' 项，请在目标目录粘贴')
  }
  async function paste(dir, source = clipboard) {
    const { ctx, signal } = current()
    if (!ctx || !source) return
    const a = await api.fileActions(ctx, dir, true, signal)
    if (!a.mutate || (source.external && !a.hostLocal)) throw Error('当前环境不支持这项文件操作')
    const paths = source.paths.filter((p, i, all) => !all.some((q) => q !== p && p.startsWith(q + '/')))
    if (!paths.length || paths.some((p) => !source.external && !valid(p))) return
    if (paths.some((path) => /[\r\n]/.test(path))) throw Error('不支持路径含换行的文件')
    const verb = source.move ? '移动' : '复制'
    if (
      !(await ask(
        verb + ' ' + paths.length + ' 项？',
        paths.join('\n') + '\n\n目标目录  ' + ctx.cwd + '/' + dir,
        { signal, ok: verb }
      ))
    )
      return
    if (!api.currentContext(ctx) || signal.aborted) return
    if (source.move && api.openFiles(ctx).some((p) => paths.some((q) => p === q || p.startsWith(q + '/'))))
      throw Error('请先关闭要移动的文件标签，以免编辑内容丢失')
    try {
      await fileTask(api, ctx, source.external ? 'import' : source.move ? 'move' : 'copy', paths, dir, signal)
      if (source === clipboard && source.move) clipboard = null
      flash('已' + verb + ' ' + paths.length + ' 项')
    } finally {
      if (api.currentContext(ctx)) refresh(dir)
    }
  }
  function highlight(row) {
    if (hover !== row) {
      hover?.removeAttribute('data-drop')
      hover = row
      row?.setAttribute('data-drop', '')
    }
  }
  list.ondragstart = (e) => {
    const row = e.target.closest('.rc-node')
    if (!row) return
    drag = items(row).map((x) => x[0])
    e.dataTransfer.effectAllowed = 'copyMove'
    e.dataTransfer.setData('text/plain', drag.join('\n'))
    e.dataTransfer.setData('application/x-rc-path', drag[0])
  }
  list.ondragover = (e) => {
    if (current().mode !== 'files' || (!drag && !e.dataTransfer.types.includes('Files'))) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = drag && !e.altKey ? 'move' : 'copy'
    highlight(e.target.closest('.rc-node'))
  }
  list.ondragleave = (e) => {
    if (!list.contains(e.relatedTarget)) highlight(null)
  }
  list.ondragend = () => {
    drag = null
    highlight(null)
  }
  list.ondrop = (e) => {
    if (current().mode !== 'files' || (!drag && !e.dataTransfer.files.length)) return
    e.preventDefault()
    e.stopPropagation()
    const row = e.target.closest('.rc-node'),
      dir = row ? (row.dataset.rc === 'folder' ? row.dataset.path : parent(row.dataset.path)) : ''
    const source = drag
      ? { paths: drag, move: !e.altKey }
      : {
          paths: [...e.dataTransfer.files]
            .map((f) => window.desktopBridge?.getPathForFile?.(f))
            .filter(Boolean),
          external: true,
        }
    list.ondragend()
    if (!source.paths.length) return flash('T3 无法读取拖入的路径')
    paste(dir, source).catch((err) => flash(err.message))
  }
  return {
    select,
    selectAll,
    paint,
    clear,
    items,
    pick,
    paste,
    canPaste: () => !!clipboard,
    compare: async (ctx, paths, signal) =>
      output('比较所选文件', await fileTask(api, ctx, 'compare', paths, '', signal), signal),
  }
}
