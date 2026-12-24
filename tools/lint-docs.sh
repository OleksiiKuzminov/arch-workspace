#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

fail=0

secret_hits="$(grep -RInE 'BEGIN PRIVATE KEY|ghp_' \
  AGENTS.md README.md docs templates architecture catalog .agents \
  --include='*.md' --include='*.yaml' --include='*.json' --include='*.toml' \
  2>/dev/null || true)"
if [[ -n "$secret_hits" ]]; then
  echo "secret-like strings found:"
  echo "$secret_hits"
  fail=1
fi

python3 - "$root" <<'PY'
import os, re, sys
root = sys.argv[1]
link_re = re.compile(r'\[[^\]]*\]\(([^)]+)\)')
failed = False
for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = [d for d in dirnames if d not in {'.git', 'node_modules'}]
    for name in filenames:
        if not name.endswith('.md'):
            continue
        path = os.path.join(dirpath, name)
        text = open(path, encoding='utf-8').read()
        for match in link_re.finditer(text):
            target = match.group(1).strip()
            if target.startswith(('http://', 'https://', 'mailto:', '#')):
                continue
            target = target.split('#', 1)[0]
            if not target:
                continue
            resolved = os.path.normpath(os.path.join(dirpath, target))
            if not os.path.exists(resolved):
                print(f"broken link: {os.path.relpath(path, root)} -> {target}")
                failed = True
sys.exit(1 if failed else 0)
PY
link_status=$?
if [[ $link_status -ne 0 ]]; then
  fail=1
fi

shopt -s globstar nullglob
mmd_files=(**/*.mmd)
if command -v mmdc >/dev/null 2>&1; then
  if [[ ${#mmd_files[@]} -eq 0 ]]; then
    echo "mermaid: no .mmd files"
  else
    for file in "${mmd_files[@]}"; do
      mmdc -i "$file" -o /tmp/arch-workspace-mmd-check.svg >/dev/null
    done
    echo "mermaid: parsed ${#mmd_files[@]} file(s)"
  fi
else
  echo "skip mermaid: mmdc not installed"
fi

if [[ $fail -ne 0 ]]; then
  echo "lint-docs: failed"
  exit 1
fi

echo "lint-docs: ok"
