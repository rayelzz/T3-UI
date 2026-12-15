// 一次性终端只接收固定命令，路径、操作和目标标识经环境变量传递。
// 逐级打开父目录，不跟随中间的符号链接。改名采用系统的排他操作，不覆盖同名目标。
const script = `import os,sys,stat,errno,ctypes,subprocess,json
root,(parts,folder,action,name,expected),token=json.loads(os.environ["RCODE_TASK"])
def valid(part):
    return part and part not in (".","..") and "/" not in part and chr(0) not in part
try:
    if not parts or not all(valid(p) for p in parts):
        raise OSError(errno.EINVAL,"path")
    if not os.path.samefile(root,"."):
        raise OSError(errno.ESTALE,"root")
    fd=os.open(".",os.O_RDONLY|os.O_DIRECTORY)
    for part in parts[:-1]:
        child=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
        os.close(fd)
        fd=child
    leaf=parts[-1]
    info=os.stat(leaf,dir_fd=fd,follow_symlinks=False)
    identity=str(info.st_dev)+"/"+str(info.st_ino)
    if not stat.S_ISLNK(info.st_mode) and folder!=stat.S_ISDIR(info.st_mode):
        raise OSError(errno.ESTALE,"type")
    result="OK"
    if action=="inspect":
        result=identity
    elif identity!=expected:
        raise OSError(errno.ESTALE,"entry")
    elif action=="rename" and valid(name):
        lib=ctypes.CDLL(None,use_errno=True)
        if sys.platform=="darwin":
            rename,exclusive=lib.renameatx_np,4
        else:
            rename,exclusive=lib.renameat2,1
        if rename(fd,os.fsencode(leaf),fd,os.fsencode(name),exclusive):
            raise OSError(ctypes.get_errno(),"rename")
    elif action=="trash":
        os.fchdir(fd)
        tool=["/usr/bin/trash","-s"] if sys.platform=="darwin" else ["/usr/bin/gio","trash"]
        if not os.access(tool[0],os.X_OK):
            result="NOTRASH"
        elif subprocess.run(tool+["./"+leaf],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:
            result="TRASHFAIL"
    else:
        raise OSError(errno.EINVAL,"name")
except AttributeError:
    result="ENOTSUP"
except OSError as error:
    result=errno.errorcode.get(error.errno,"ERROR")
print(token+":"+result+":",flush=True)`

const errors = {
  EEXIST: '已有同名文件或文件夹，请换个名称',
  ENOTEMPTY: '已有同名文件夹，请换个名称',
  ENOENT: '文件或文件夹已不存在，请刷新后重试',
  ESTALE: '原来的文件或文件夹已变化，请重新选择',
  ENAMETOOLONG: '名称过长，请缩短后重试',
  EINVAL: '名称无效，请换个名称',
  EACCES: '没有权限修改此目录',
  EPERM: '当前机器不允许这项操作',
  ELOOP: '无法通过符号链接修改其他目录',
  ENOTDIR: '父目录已变化或是符号链接，请重新选择',
  ENOTSUP: '此环境不支持安全重命名',
  NOTRASH: '当前环境没有可用的废纸篓，已取消删除',
  TRASHFAIL: '无法移到废纸篓，请检查文件状态和权限',
}

export function entryMutation({ run, tabs, panel, fileState, reg, currentContext }) {
  return async (ctx, path, folder, action, name, signal, expected) => {
    if (!currentContext(ctx) || signal.aborted) throw Error('会话已切换，请重新选择')
    const parts = path.split('/')
    const next = action === 'rename' ? [...parts.slice(0, -1), name].join('/') : null
    const affected = (tab) =>
      tab.kind === 'file' &&
      !tab.attachment &&
      (tab.relativePath === path || (folder && tab.relativePath.startsWith(path + '/')))
    if (action !== 'inspect') {
      for (const tab of panel(ctx)?.surfaces || []) {
        if (!affected(tab)) continue
        const { edits } = fileState(ctx, tab.relativePath)
        if (edits && reg.get(edits)?.data) throw Error('文件正在保存，请稍后重试')
      }
    }
    const result = await run(ctx, script, [parts, folder, action, name, expected], signal)
    if (action === 'inspect' && /^\d+\/\d+$/.test(result)) return result
    if (result !== 'OK') throw Error(errors[result] || '文件操作失败，请检查名称和目录权限')
    // 只更新发起操作的会话。移动整个目录时，已打开的子文件也跟随新路径。
    const p = panel(ctx)
    const files = p?.surfaces.filter(affected) || []
    if (files.length) {
      const store = tabs.getState()
      if (next) {
        let active = p.activeSurfaceId
        for (const tab of files) {
          const target = next + tab.relativePath.slice(path.length)
          reg.refresh(fileState(ctx, target).file)
          store.openFile(ctx, target, tab.revealLine, tab.tabMode)
          const id = panel(ctx).activeSurfaceId
          store.moveSurface(ctx, id, p.surfaces.indexOf(tab))
          if (tab.id === active) active = id
        }
        if (active) store.activateSurface(ctx, active)
        if (!p.isOpen) store.close(ctx)
      }
      store.closeSurfaces(
        ctx,
        files.map((t) => t.id)
      )
    }
    return next
  }
}
