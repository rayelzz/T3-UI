// T3 的提交接口没有 amend。仅在用户明确选择修改上次提交时，复用当前环境的独立终端。
// 临时索引从 HEAD 开始，避免把其他文件的暂存内容带入提交。成功后只同步勾选路径。
const script = `import base64,json,os,subprocess,tempfile
cwd,(branch,head,paths,message),token=json.loads(os.environ.pop("RCODE_TASK"))
os.environ.update(GIT_TERMINAL_PROMPT="0",GIT_LITERAL_PATHSPECS="1")
def git(*args,data=b"",index=None):
    env=dict(os.environ,GIT_INDEX_FILE=index) if index else os.environ
    return subprocess.run(["git",*args],input=data,env=env,stderr=subprocess.DEVNULL,stdout=subprocess.PIPE,check=True,timeout=75).stdout.strip()
def current():
    return git("symbolic-ref","--short","HEAD").decode()==branch and git("rev-parse","HEAD").decode()==head
def amend():
    if not os.path.samefile(cwd,".") or not current(): return "changed"
    os.chdir(os.fsdecode(git("rev-parse","--show-toplevel")))
    if git("ls-files","--unmerged") or any(os.path.exists(git("rev-parse","--git-path",p)) for p in ("MERGE_HEAD","CHERRY_PICK_HEAD","REVERT_HEAD","rebase-merge","rebase-apply")):
        return "conflict"
    spec=b"".join(os.fsencode(p)+bytes(1) for p in paths)
    opts=["--pathspec-from-file=-","--pathspec-file-nul"]
    with tempfile.TemporaryDirectory() as temp:
        idx=os.path.join(temp,"index")
        git("read-tree",head,index=idx)
        if paths: git("add","-A",*opts,data=spec,index=idx)
        real=git("rev-parse","--git-path","index")
        def version():
            s=os.stat(real)
            return s.st_ino,s.st_mtime_ns,s.st_size
        before=version()
        if not current(): return "changed"
        git("commit","--amend","--file=-",data=message.encode(),index=idx)
        try:
            sha=git("rev-parse","HEAD").decode()
            if paths:
                if version()!=before or git("symbolic-ref","--short","HEAD").decode()!=branch: return "index"
                git("reset","-q",sha,*opts,data=spec)
            return sha
        except (OSError,subprocess.SubprocessError): return "index"
try:
    result=amend()
except (OSError,subprocess.SubprocessError):
    result="failed"
print(token+":"+base64.b64encode(result.encode()).decode()+":",flush=True)`

export async function amendCommit(run, ctx, branch, paths, message, head, signal) {
  const result = atob(await run(ctx, script, [branch, head, paths, message], signal, 90000))
  if (result === 'changed') throw Error('分支或上次提交已变化，请重新选择「修改上次提交」')
  if (result === 'conflict') throw Error('请先完成正在进行的合并或变基')
  if (result === 'index') return { indexSyncFailed: true }
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(result)) throw Error('修改上次提交失败，请检查 Git 状态')
  return { commitSha: result }
}
