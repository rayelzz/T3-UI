#!/bin/sh
# 仅在改动玻璃组件时运行。日常同步直接使用已经构建的本地模块。
set -eu
src="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/t3ui-glass.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
cd "$work"

rev=ce60ac1563d41a28db965233eeb793e6608b7774
curl -fsSL --retry 2 "https://codeload.github.com/bilalgursen/liquid-glass/tar.gz/$rev" -o upstream.tgz
echo "5bb7b57b82d40cb143b3a7a576364b5b891eb380ae1984e5d60d1205f85351fb  upstream.tgz" | shasum -a 256 -c -
tar -xzf upstream.tgz --strip-components=1 "liquid-glass-$rev/src/components/liquid-glass" \
  "liquid-glass-$rev/LICENSE" "liquid-glass-$rev/tsconfig.json"
cp "$src/project-icon.tsx" "$src/project-icon.css" src/
printf '%s\n' '{"private":true,"type":"module"}' > package.json
npm install --no-save --no-package-lock --ignore-scripts --no-audit --no-fund \
  react@19.3.1 react-dom@19.3.1 @ui-sdk/core@0.1.0-beta.13 @ui-sdk/react@0.1.0-beta.13 \
  tailwindcss@4.3.5 @tailwindcss/cli@4.3.5 esbuild@0.27.7
node_modules/.bin/tailwindcss -i src/project-icon.css -o src/compiled.css --minify
node_modules/.bin/esbuild src/project-icon.tsx --bundle --minify --format=esm --target=es2022 \
  --jsx=automatic --loader:.css=text --legal-comments=inline --outfile=icon.js
{
  echo '/* 由 glass/build.sh 生成，请修改对应源文件。'
  cat LICENSE node_modules/react/LICENSE node_modules/tailwindcss/LICENSE
  echo '*/'
  # React 会把玻璃组件的样式放到 T3 样式之前。给它单独的层，避免抢先声明
  # T3 的 components 层，导致基础样式覆盖消息居中和内边距。
  sed 's/@layer components{/@layer rcode-project-glass{/g' icon.js
} > glass.bundle.js
if grep -Eq '@layer[[:space:]]+components([^[:alnum:]_-]|$)' glass.bundle.js; then
  echo '玻璃样式与 T3 的 components 层重名，未替换现有组件。' >&2
  exit 1
fi
cp glass.bundle.js "$src/../ui/"
