import { task } from './work-tools.js'
import { ask } from './actions.js'
import { flash } from './common.js'

// T3 没有直接提供的 Git 子命令。只执行固定操作，不把分支名、文件名插进终端命令。
// 确认框前后重读 HEAD、暂存区和所选文件；目录、改名、冲突不能被当成普通单文件回滚。
const base = String.raw`import os,json,subprocess,base64,hashlib,re,stat
root,(op,p,expected,stamp),token=json.loads(os.environ['RCODE_TASK'])
os.environ.update(GIT_LITERAL_PATHSPECS='1',GIT_TERMINAL_PROMPT='0',GIT_EDITOR='true')
def git(*args,optional=False):
    r=subprocess.run(['git','--no-pager',*args],stdin=subprocess.DEVNULL,capture_output=True,timeout=48)
    if r.returncode and not optional:raise ValueError('Git 操作未完成，请检查改动、权限和分支状态')
    return r.stdout.decode('utf8','replace').rstrip('\n') if not r.returncode else ''
def safe(path):
    if not path or any(x in ('','.','..','.git') for x in path.split('/')):raise ValueError('无效路径')
    if os.path.realpath(os.path.dirname(path))!=os.path.abspath(os.path.dirname(path)):raise ValueError('上级目录是链接')
def ref(v):
    if not v or v.startswith('-') or any(ord(c)<32 for c in v):raise ValueError('无效引用')
    return v
def run():
    if not os.path.samefile(root,'.'):raise ValueError('工作目录已变化')
    paths=p.get('paths',[])
    name=p.get('name','')
    for f in paths:safe(f)
    head=git('rev-parse','--verify','HEAD',optional=True)
    branch=git('symbolic-ref','--short','HEAD',optional=True)
    top=git('rev-parse','--show-toplevel')
    if (expected or '')!=branch:raise ValueError('分支已变化，请刷新后重试')
`
const check = String.raw`    if not os.path.samefile(top,'.'):raise ValueError('请在仓库根目录执行此操作')
    h=hashlib.sha256()
    def add(x):h.update(x.encode()+b'\0')
    add(head);add(branch);add(git('ls-files','-s','-z'))
    add(git('status','--porcelain=v1','-z','-uall'))
    if op=='remote':add(git('remote','-v'))
    if name:add(git('rev-parse','--verify','--end-of-options',name,optional=True))
    for f in paths:
        if os.path.lexists(f) and op!='ignore':
            st=os.lstat(f)
            if not stat.S_ISREG(st.st_mode) or st.st_size>64000000:raise ValueError('请单独处理目录、链接或大文件')
            add(str(st.st_mode))
            with open(f,'rb') as stream:
                for piece in iter(lambda:stream.read(65536),b''):h.update(piece)
    if not stamp:return {'stamp':h.hexdigest(),'head':head[:10]}
    if h.hexdigest()!=stamp:raise ValueError('仓库或所选文件已变化，请重新确认')
`
const read = String.raw`    if op=='recent':return git('log','-60','--format=%h %as %an │ %s')[:14000]
    if op=='info':
        return {'stash':git('stash','list','--format=%H%x09%gs','-30').splitlines(),'remotes':git('remote').splitlines(),'trees':git('worktree','list','--porcelain').split('\n\n'),'operation':next((v for v,f in [('rebase','rebase-merge'),('rebase','rebase-apply'),('merge','MERGE_HEAD'),('cherry-pick','CHERRY_PICK_HEAD')] if os.path.exists(git('rev-parse','--git-path',f))),None)}
    if op=='status':return git('status','--short','--branch','--untracked-files=all')[:16000]
    if op=='identity':
        n=git('config','user.name',optional=True)
        e=git('config','user.email',optional=True)
        return n+' <'+e+'>' if n and e else ''
    if op=='authors':return git('log','-50','--format=%an <%ae>').splitlines()
    if op=='messages':return git('log','-12','--format=%s').splitlines()
    if op=='history':return git('log','--follow','-80','--format=%h %as %an │ %s','--',paths[0])[:14000]
    if op=='compare':return git('diff','--no-ext-diff','--no-textconv',ref(name),'--',*paths)[:16000]
    if op=='staged':return git('diff','--cached','--no-ext-diff','--no-textconv','--',*paths)[:16000]
    if op=='check':return git('diff','--no-ext-diff','--no-textconv','-U0','HEAD','--',*paths)[:16000]
    if op=='site':
        url=git('remote','get-url','origin')
        match=re.fullmatch(r'(?:https://|git@)([a-zA-Z0-9.-]+)[:/]([a-zA-Z0-9_./-]+?)(?:\.git)?',url)
        if not match:raise ValueError('未识别仓库网页地址')
        return 'https://'+match[1]+'/'+match[2]
    if op=='index':
        raw=iter(git('status','--porcelain=v1','-z','-uall').split('\0'))
        rows=[]
        for line in raw:
            if not line:continue
            x,y=line[:2]
            if x in 'RC':next(raw)
            rows.append([line[3:],x,y])
        return rows
    raise ValueError('未知查询')
`
const files = String.raw`    if op=='ignore':
        path=paths[0]
        kind=p['kind']
        if git('ls-files','--',path):raise ValueError('已跟踪的文件不能直接加入忽略规则')
        if kind=='folder':path=os.path.dirname(path)
        if not path:raise ValueError('不能忽略仓库根目录')
        def escape(s):return re.sub(r'([\\*?!#\[\] ])',r'\\\1',s)
        line='*'+escape(os.path.splitext(path)[1]) if kind=='ext' else '/'+escape(path)+('/' if os.path.isdir(path) else '')
        if line=='*':raise ValueError('没有扩展名')
        dest='.gitignore' if not p['local'] else git('rev-parse','--git-path','info/exclude')
        if os.path.islink(dest) or (os.path.exists(dest) and not os.path.isfile(dest)):raise ValueError('需要常规忽略文件')
        if p['local'] and os.path.realpath(os.path.dirname(dest))!=os.path.abspath(os.path.dirname(dest)):raise ValueError('忽略目录是链接')
        with open(dest,'a+',encoding='utf8') as f:
            f.seek(0);text=f.read()
            if line not in text.splitlines():f.write(('\n' if text and not text.endswith('\n') else '')+line+'\n')
        return line
    if not paths:raise ValueError('请选择文件')
    if op=='stage':return git('add','--',*paths)
    if op=='unstage':
        if head:return git('restore','--staged','--',*paths)
        return git('rm','--cached','--',*paths)
    if op=='stash':
        if not head:raise ValueError('尚无首次提交')
        return git('stash','push','-u','-m',p['message'],'--',*paths)
    if op=='commitIndex':
        existing=set(git('diff','--cached','--no-renames','--name-only','-z').strip('\0').split('\0'))
        if existing!=set(paths):raise ValueError('暂存范围与勾选不一致，请先整理暂存区')
        if any(os.path.exists(git('rev-parse','--git-path',f)) for f in ['MERGE_HEAD','rebase-merge','rebase-apply','CHERRY_PICK_HEAD']):raise ValueError('请先完成当前 Git 操作')
        git('commit',*(['--no-verify'] if p.get('skip') else []),'-m',p['message'])
        return git('log','-1','--format=%h %s')
    raise ValueError('无效操作')
`
const refs = String.raw`    if op in ('apply','pop','drop'):
        slot='stash@{'+str(int(p['index']))+'}'
        if git('rev-parse','--verify',slot)!=name:raise ValueError('储藏已变化')
        return git('stash',op,slot)
    if op=='undo':
        if name!=head:raise ValueError('最后一次提交已变化')
        if not head or not git('rev-parse','--verify','HEAD^',optional=True):raise ValueError('没有可撤销的上一次提交')
        if git('branch','-r','--contains','HEAD'):raise ValueError('提交已推送，不执行撤销')
        return git('reset','--soft','HEAD^')
    if op=='progress':
        if name not in ('rebase','merge','cherry-pick') or p['step'] not in ('continue','skip','abort'):raise ValueError('无效操作')
        return git(name,'--'+p['step'])
    if op=='prune':return git('worktree','prune','--verbose')
    if op=='remote':
        remote=ref(name)
        if p['action']=='remove':return git('remote','remove',remote)
        if p['action'] not in ('add','set-url') or not re.fullmatch(r'(https://|ssh://|git@)[\w./:@-]+',p['url']):raise ValueError('请输入不带密钥的 HTTPS 或 SSH 地址')
        return git('remote',p['action'],remote,p['url'])
    if op in ('pushTo','pullFrom','pushTag','deleteTagRemote','deleteRemote'):
        remote=ref(p['remote'])
        if remote not in git('remote').splitlines():raise ValueError('远程仓库已变化')
        prefix='refs/tags/' if 'Tag' in op else 'refs/heads/'
        target=prefix+ref(name)
        git('check-ref-format',target)
        if op=='pullFrom':return git('pull','--ff-only',remote,target)
        if op=='pushTo':return git('push',remote,'HEAD:'+target)
        if op=='pushTag':return git('push',remote,target)
        return git('push',remote,'--delete',target)
    if op=='rename':
        if name==branch:raise ValueError('请先切换到其他分支再重命名')
        return git('branch','-m',ref(name),ref(p['to']))
    if op=='delete':return git('branch','-d',ref(name))
    if op=='tag':return git('tag',ref(name))
    if op=='deleteTag':return git('tag','-d',ref(name))
    if op=='newFrom':return git('branch',ref(p['to']),ref(name))
    if op in ('merge','rebase'):
        if git('status','--porcelain'):raise ValueError('请先提交或储藏工作区改动')
        return git(op,ref(name))
    raise ValueError('无效操作')
`
const tail = String.raw`try:result={'value':run()}
except ValueError as e:result={'error':str(e)}
except (StopIteration,IndexError,OSError,subprocess.SubprocessError):result={'error':'操作未完成，请刷新 Git 状态并检查权限'}
print(token+':'+base64.b64encode(json.dumps(result).encode()).decode()+':',flush=True)`

export function gitOperations(api, current, refresh) {
  let busy = false
  const byFolder = new Map()
  function bind() {
    const { ctx, signal, meta } = current()
    const branch = meta?.refName || ''
    if (!byFolder.has(ctx.folder)) byFolder.set(ctx.folder, [])
    const logs = byFolder.get(ctx.folder)
    const active = () =>
      !signal.aborted && api.currentContext(ctx) && current().meta?.refName === meta?.refName
    async function call(op, p = {}, write = false, stamp = null) {
      if (!active()) throw Error('会话或分支已变化')
      const rights = await api.fileActions(ctx, '', true, signal)
      if (!rights.terminalAccess || (write && (!rights.canGit || !rights.canWrite)))
        throw Error('当前环境没有对应的终端或写入权限')
      const code = write
        ? check + (['stage', 'unstage', 'stash', 'ignore', 'commitIndex'].includes(op) ? files : refs)
        : read
      if (!active()) throw Error('会话或分支已变化')
      return task(api, ctx, base + code + tail, [op, p, branch, stamp], signal)
    }
    async function change(title, op, p = {}, danger = false) {
      if (busy) throw Error('请等待前一个 Git 操作完成')
      const { stamp, head } = await call(op, p, true)
      const detail = [
        ctx.cwd,
        (branch || '分离 HEAD') + ' · ' + head,
        p.remote,
        p.name,
        p.to,
        p.url,
        p.message,
        ...(p.paths || []),
      ]
        .filter(Boolean)
        .join('\n')
      if (!(await ask(title + '？', detail, { danger, ok: title, signal })) || !active()) return false
      if (busy) throw Error('已有 Git 操作在进行')
      busy = true
      try {
        api.branches.ensureSaved(ctx)
        await call(op, p, true, stamp)
        logs.unshift(title + ' · 已完成')
        logs.length = Math.min(20, logs.length)
        if (active()) flash(title + '已完成')
        return true
      } catch (e) {
        logs.unshift(title + ' · ' + e.message)
        throw e
      } finally {
        busy = false
        if (active()) {
          api.branches.refreshFiles(ctx)
          await api.branches.refreshStatus(ctx).catch(() => {})
          if (active()) refresh()
        }
      }
    }
    return { call, change, logs, active, ctx, signal, branch }
  }
  return bind
}
