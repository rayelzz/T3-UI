// T3 尚未内置 Winc。用本机独立终端交给 macOS 打开，文件名不经过 shell 解析。
const script = `import json,os,subprocess
root,(bundle,path,window),token=json.loads(os.environ["RCODE_TASK"])
result="ERROR"
try:
    if not os.path.samefile(root,".") or path and any(part in ("",".","..") for part in path.split("/")):
        result="STALE"
    elif path and not os.path.exists(path):
        result="MISSING"
    elif subprocess.run(["/usr/bin/open",*(["-n"] if window else []),"-b",bundle,os.path.join(root,path)],stdin=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
        result="OK"
except OSError:
    pass
print(token+":"+result+":",flush=True)`

export async function openWinc(run, ctx, bundle, path, signal, window = false) {
  const result = await run(ctx, script, [bundle, path, window], signal)
  if (result === 'STALE') throw Error('工作目录已变化，请重新打开菜单')
  if (result === 'MISSING') throw Error('文件或文件夹已不存在，请刷新后重试')
  if (result !== 'OK') throw Error('无法用 Winc 打开，请检查应用是否已安装或选择其他打开方式')
}
