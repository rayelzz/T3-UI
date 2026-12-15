// 按声明行识别符号，用缩进或标题级别组织层次。
const declaration =
  /^(?:(?:export|default|declare|abstract|static|private|public|protected|internal|async|final|sealed|open|data|inline|const|override|suspend|unsafe|partial|pub(?:\([^)]*\))?)\s+)*(def|function\*?|fn|func|fun|class|interface|enum|struct|type|trait|union|protocol|extension|namespace|module|mod|object|record)\s+(?:<[^>]*>\s*)?([\p{L}_$][\p{L}\p{N}_$]*)/u
const variable = /^(?:export\s+)?(?:const|let|var|val)\s+([\p{L}\p{N}_$]+)(?:\s*:[^=;]+)?\s*=\s*(.*)/u
const method =
  /^(?:(?:public|private|protected|static|abstract|async|override|get|set|readonly|final)\s+)*(#?[\w$]+)\s*(?:<[^>]*>)?\s*\([^;]*\)\s*(?::[^;{]+)?\s*\{/
const typed = /^(?:[\w:<>,\[\]?]+[ \t*&]+)+([\w:~]+)\s*\(/
const control = /^(?:if|else|for|while|switch|catch|return|throw|await|new|case|do|try|yield|match|with)\b/

function codeSymbol(text, lang, level, next) {
  if (control.test(text)) return
  let m
  // C 的复合字面量和布局宏也经常出现 “函数调用后跟左花括号”。
  if (lang === 'c' && level) return
  if (lang === 'go' && (m = /^func\s*\([^)]+\)\s*(\w+)/.exec(text))) return ['method', m[1]]
  if (lang === 'rs' && (m = /^impl(?:<[^>]*>)?\s+([^{]+)/.exec(text))) return ['module', m[1].trim()]
  if ((m = declaration.exec(text))) {
    if (/^(?:function\*?|def|fn|func|fun)$/.test(m[1])) return ['function', m[2]]
    if (/^(?:namespace|module|mod)$/.test(m[1])) return ['module', m[2]]
    return ['type', m[2]]
  }
  if ((m = variable.exec(text))) {
    if (/^(?:async\s+)?(?:function\b|(?:<[^>]+>)?\s*(?:\([^;]*\)|[\w$]+)\s*(?::[^=]+)?=>)/.test(m[2]))
      return ['function', m[1]]
    if (!level) return ['variable', m[1]]
  }
  if (lang === 'py' && !level && (m = /^([\p{L}\p{N}_]+)(?:\s*:[^=]+)?\s*=(?!=)/u.exec(text)))
    return ['variable', m[1]]
  if (level && (m = method.exec(text))) return ['method', m[1]]
  if (!/^(?:c|cc|cpp|cxx|h|hh|hpp|m|mm|java|cs|kt|kts)$/.test(lang)) return
  if ((m = /^#\s*define\s+(\w+)/.exec(text))) return ['variable', m[1]]
  if (text.startsWith('typedef ')) {
    m = /\(\s*\*\s*(\w+)\s*\)/.exec(text) || /[\s*}](\w+)\s*(?:\[[^\]]*\])?\s*;\s*$/.exec(text)
    if (m) return ['type', m[1]]
    return
  }
  if (!level && (m = /^}\s*(\w+)\s*;/.exec(text))) return ['type', m[1]]
  if ((m = typed.exec(text)) && (/^[^{;]*\{/.test(text) || next.startsWith('{') || !text.includes(')')))
    return ['function', m[1]]
}

export async function extractSymbols(path, contents, signal) {
  const lang = path.split('/').pop().toLowerCase().split('.').pop()
  if (/^(?:txt|log|svg|xml|html|css|scss|sass|less|env|gitignore)$/.test(lang)) return []
  const markdown = /^(?:md|mdx|markdown|mdown)$/.test(lang)
  const lines = contents.split('\n')
  const parents = [],
    rows = []
  let fence, comment
  for (let i = 0; i < lines.length; i++) {
    // 大文件分批处理，让出主线程给输入、滚动和切换项目。
    if (i && i % 1024 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (signal.aborted) return []
    }
    const raw = lines[i]
    if (!raw || raw.length > 4096) continue
    let text = raw.trim()
    if (!text) continue
    let level = raw.length - raw.trimStart().length
    let item, match
    if (markdown) {
      if (fence) {
        if (text.startsWith(fence) && !text.split(fence[0]).join('').trim()) fence = null
        continue
      }
      if ((match = /^(?:`{3,}|~{3,})/.exec(text))) {
        fence = match[0]
        continue
      }
      if (level > 3 || !(match = /^(#{1,6})\s+(.+)/.exec(text))) continue
      level = match[1].length
      item = ['heading', match[1] + ' ' + match[2].replace(/\s+#+$/, '')]
    } else if (/^(?:ini|toml|properties|cfg|conf)$/.test(lang)) {
      if ((match = /^\[\[?([^\]]+)\]/.exec(text))) item = ['section', match[1]]
    } else if (/^(?:yml|yaml|json|jsonc)$/.test(lang)) {
      if ((match = /^["']?([\w.\p{L}-]+)["']?\s*:/u.exec(text))) item = ['section', match[1]]
    } else if (lang === 'sql') {
      if (
        (match =
          /^create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+)?(table|view|function|procedure|index|trigger|type|schema|sequence)\s+(?:if\s+not\s+exists\s+)?([^ (]+)/i.exec(
            text
          ))
      )
        item = [/function|procedure|trigger/i.test(match[1]) ? 'function' : 'type', match[2]]
    } else if (lang === 'makefile' || lang === 'mk') {
      if ((match = /^([\w./%-]+)\s*:(?!=)/.exec(text))) item = ['function', match[1]]
    } else if (/^(?:sh|bash|zsh|fish)$/.test(lang)) {
      if ((match = /^(?:function\s+([\w.-]+)|([\w.-]+)\s*\(\s*\))/.exec(text)))
        item = ['function', match[1] || match[2]]
    } else {
      if (comment) {
        if (text.includes(comment)) comment = null
        continue
      }
      if (text.startsWith('//') || (lang === 'py' && text.startsWith('#'))) continue
      if (text.startsWith('/*') || (lang === 'py' && /^(?:"""|''')/.test(text))) {
        const end = text.startsWith('/*') ? '*/' : text.slice(0, 3)
        if (!text.slice(end.length).includes(end)) comment = end
        continue
      }
      text = text.replace(/^(?:@[\w.]+(?:\([^)]*\))?\s+)+/, '')
      item = codeSymbol(text, lang, level, lines[i + 1]?.trimStart() || '')
    }
    if (!item) continue
    while (parents.length && parents.at(-1).level >= level) parents.pop()
    let [kind, name] = item
    if (kind === 'function' && parents.at(-1)?.kind === 'type') kind = 'method'
    rows.push({ kind, name, line: i + 1, depth: parents.length })
    if (kind !== 'variable') parents.push({ level, kind })
  }
  return rows
}
