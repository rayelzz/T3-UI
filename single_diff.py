"""给外部前端的原生差异面板传递单文件参数。只生成独立副本，保留全部原版资源。"""
import hashlib
import json
import re


def panel_variant(source):
    # 从真实读取点确定变量，不依赖 Nightly 的压缩名。必须整组匹配，否则继续用原生面板。
    def one(pattern):
        found = list(re.finditer(pattern, source))
        if len(found) != 1:
            raise ValueError("差异面板接口已变化")
        return found[0]

    layout, react = one(r',([\w$]+)=[\w$]+\.diffLayout,\[[\w$]+,[\w$]+\]=\(0,([\w$]+)\.useState\)').groups()
    start = one(r'let [\w$]+=([\w$]+)\.kind===`turn`\?\1\.turnId:null,')
    scope = start[1]
    cwd, repository, root = one(r',([\w$]+)=[\w$]+\?null:([\w$]+)\?\.cwd\?\?([\w$]+),').groups()
    request = one(r'ignoreWhitespace:[\w$]+,metadataOnly:!0(?=,\.\.\.[\w$]+===null\?\{sourceKind:[\w$]+===`unstaged`\?`working-tree`)')
    cache = one(r'JSON\.stringify\(\[[\w$]+\.environmentId,[\w$]+\?\.threadId\?\?null,[\w$]+,[\w$]+,[\w$]+,[\w$]+,[\w$]+\]\)')
    reveal = one(r'\.kind===`turn`\?[\w$]+\.filePath\?\?null:null,[\w$]+=[\w$]+\.kind===`turn`\?[\w$]+\.revealRequestId:0')
    key = one(r'`\$\{[\w$]+\.environmentId\}:\$\{[\w$]+\.threadId\}:\$\{[\w$]+\}`')
    segment = one(r'variant:`segmented`,value:([\w$]+),onValueChange:([\w$]+),children:\[[\w$]+,[\w$]+\]')
    value, change = segment.groups()
    memo = one(r'let ' + re.escape(value) + r';[^;]{1,240}=\[' + re.escape(layout) + r'\][^;]{0,100};')

    # 路径进入请求、保留上一帧数据的键及滚动/折叠范围。原生“全部”与分支、提交视图不共享布局。
    setup = (
        f'const rcTarget={scope}[Symbol.for("t3-ui.single-diff")];'
        f'const rcSingle={scope}.kind==="unstaged"&&rcTarget?.root==={root}&&{cwd}==={root}?rcTarget:null;'
        f'const [rcLayout,rcSetLayout]=(0,{react}.useState)(["split"]);'
        f'if(rcSingle){{{cwd}=rcSingle.cwd;{layout}=rcLayout[0];'
        f'if(rcSingle.repositoryPath){repository}={{cwd:rcSingle.cwd,name:rcSingle.repositoryPath,repositoryPath:rcSingle.repositoryPath}}}}'
    )
    edits = [
        (start.start(), start.start(), setup),
        (request.start(), request.end(), request[0].replace('metadataOnly:!0',
            '...rcSingle?{file:rcSingle.file,includeFileFingerprints:!0}:{metadataOnly:!0}')),
        (cache.start(), cache.end(), cache[0][:-2]+',rcSingle?.file.path])'),
        (key.start(), key.end(), key[0]+'+(rcSingle?JSON.stringify([rcSingle.cwd,rcSingle.file.path]):"")'),
        (reveal.start(), reveal.end(), reveal[0].replace('null:null,','null:rcSingle?.file.path??null,')[:-1]+'rcSingle?.id??0'),
        (memo.end(), memo.end(), f'if(rcSingle){value}=rcLayout;'),
        (segment.start(2), segment.end(2), f'rcSingle?(v=>{{if(v[0]==="stacked"||v[0]==="split")rcSetLayout([v[0]])}}):{change}'),
    ]
    for left, right, code in sorted(edits, reverse=True):
        source = source[:left] + code + source[right:]
    return source


def install_panel(stage, html, modules):
    panels = list((stage / "assets").glob("DiffPanel-*.js"))
    if len(panels) != 1 or '<head>' not in html or 'type="importmap"' in html:
        return html
    original = panels[0]
    try:
        data = panel_variant(original.read_text(encoding="utf-8")).encode()
    except ValueError:
        print("当前版本的差异面板结构已变化，保留 T3 自带视图。")
        return html
    name = f'sidebar-diff-{hashlib.sha256(data).hexdigest()[:16]}.js'
    original.with_name(name).write_bytes(data)
    mapping = json.dumps({'imports': {f'/assets/{original.name}': f'/assets/{name}'}})
    modules['singleDiff'] = True
    return html.replace('<head>', '<head>\n    <script type="importmap">'+mapping+'</script>', 1)
