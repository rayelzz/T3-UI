// T3 的 writeFile 会截断同名文件。用当前环境的独立终端执行排他创建，
// 不向用户的终端发输入。路径只经环境变量传递，不拼接到命令中。
const script = `import os,json,errno
root,(parts,folder),token=json.loads(os.environ["RCODE_TASK"])
result="OK"
try:
    if not parts or any(p in ("",".","..") or "/" in p for p in parts):
        raise OSError(errno.EINVAL,"path")
    flags=os.O_RDONLY|os.O_DIRECTORY
    fd=os.open(root,flags)
    if not os.path.samestat(os.fstat(fd),os.stat(".")):
        raise OSError(errno.ESTALE,"cwd")
    for name in parts[:-1]:
        try:
            os.mkdir(name,dir_fd=fd)
        except FileExistsError:
            pass
        child=os.open(name,flags|os.O_NOFOLLOW,dir_fd=fd)
        os.close(fd)
        fd=child
    if folder:
        os.mkdir(parts[-1],dir_fd=fd)
    else:
        os.close(os.open(parts[-1],os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o666,dir_fd=fd))
except OSError as error:
    result=errno.errorcode.get(error.errno,"ERROR")
print(token+":"+result+":",flush=True)`

const messages = {
  EEXIST: '已有同名文件或文件夹，请换个名称',
  EACCES: '没有权限在此目录新建',
  EPERM: '没有权限在此目录新建',
  ENOTDIR: '上级路径不是目录，或包含符号链接',
  ELOOP: '不能通过符号链接新建',
  ENOENT: '目标目录已不存在',
  ENAMETOOLONG: '名称或路径过长',
  EROFS: '当前目录只读',
  ESTALE: '工作目录已变化，请重新选择',
}

export function entryCreator(run) {
  return async (ctx, path, folder, signal) => {
    const code = await run(ctx, script, [path.split('/'), folder], signal)
    if (code !== 'OK') throw Error(messages[code] || '新建失败，请检查名称和目标目录')
  }
}
