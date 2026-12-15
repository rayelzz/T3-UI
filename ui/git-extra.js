// T3 的 listRefs 不含标签，分支对比只返回相对基线的提交，刷新状态也不会获取全部远端分支。
// 补充查询和获取操作复用独立终端。命令及参数结构固定，分支名和用户输入都不进入 shell。
const script = `import os,json,subprocess,base64
root,(op,arg),token=json.loads(os.environ["RCODE_TASK"])
def git(*args):
    return subprocess.run(["git","--no-pager",*args],stdin=subprocess.DEVNULL,stderr=subprocess.DEVNULL,stdout=subprocess.PIPE,check=True,timeout=55).stdout.decode("utf-8","replace")
os.environ["GIT_TERMINAL_PROMPT"]="0"
try:
    if not os.path.samefile(root,"."):
        result={"error":"cwd"}
    elif op=="tags":
        names=git("for-each-ref","--sort=refname","--format=%(refname:strip=2)","refs/tags").splitlines()
        result={"tags":names,"points":git("tag","--points-at","HEAD").splitlines() if names and arg else []}
    elif op=="last":
        sha,message=git("log","-1","--format=%H%x00%B").split(chr(0),1)
        result={"sha":sha,"message":message.rstrip()}
    elif op=="status":
        raw=iter(git("status","--porcelain=v1","-z","--untracked-files=all").split(chr(0)))
        files=[]
        for line in raw:
            if not line: continue
            x,y=line[:2]
            old=next(raw) if x in "RC" else None
            kind="U" if "U" in (x,y) or x==y in ("A","D") else x if x!=" " else y
            files.append({"path":line[3:],"previousPath":old if x=="R" else None,"code":kind})
        result={"files":files}
    elif op=="history":
        data=git("log","-z","-51","--skip="+str(arg),"--format=%H%x00%s%x00%an%x00%as").split(chr(0))
        rows=[data[i:i+4] for i in range(0,len(data)-3,4)]
        result={"commits":rows[:50],"more":len(rows)>50}
    elif op=="fetch":
        git("fetch","--quiet")
        result={"ok":True}
except (OSError,subprocess.SubprocessError):
    result={"error":op}
print(token+":"+base64.b64encode(json.dumps(result).encode()).decode()+":",flush=True)`

const errors = {
  cwd: '工作目录已变化，请重新打开分支菜单',
  tags: '无法读取标签',
  history: '无法读取历史，请检查仓库是否已有提交',
  last: '无法读取上次提交，请检查仓库是否已有提交',
  status: '无法读取 Git 改动，请检查当前工作目录',
  fetch: '获取失败，请检查远程仓库和登录状态',
}

export async function gitExtra(run, ctx, op, signal, arg) {
  const text = await run(ctx, script, [op, arg], signal, op === 'fetch' ? 60000 : 15000)
  const data = JSON.parse(atob(text))
  if (data.error) throw Error(errors[data.error] || 'Git 操作未完成')
  return data
}
