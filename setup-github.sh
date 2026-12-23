#!/usr/bin/env bash
# Nova AI — ربط الريبو تاع GitHub (كيتشغّل مرة وحدة فـ مجلّد المشروع تاع الويب)
# استعمال:  bash setup-github.sh https://github.com/USER/nova-ai.git
set -u

REPO="${1:-}"
BLUE='\033[0;36m'; GREEN='\033[0;32m'; RED='\033[0;31m'; RST='\033[0m'
say()  { printf "${BLUE}▸${RST} %s\n" "$1"; }
ok()   { printf "${GREEN}✔${RST} %s\n" "$1"; }
die()  { printf "${RED}✘${RST} %s\n" "$1"; exit 1; }

[ -z "$REPO" ] && die "عطيني رابط الريبو: bash setup-github.sh https://github.com/USER/nova-ai.git"
[ ! -f package.json ] && die "شغّل السكريبت فـ مجلّد المشروع تاع الويب (فيه package.json)"

command -v git >/dev/null 2>&1 || die "git ماكانش منصّب — نصّبو من git-scm.com"

# 1) .gitignore — كنزيدو غير اللي ناقص، ما كنمسحوش تاعك
say "نظبّط .gitignore (بلا ما نمسح اللي عندك)"
touch .gitignore
add_rule() { grep -qxF "$1" .gitignore || echo "$1" >> .gitignore; }
add_rule "node_modules/"
add_rule ".next/"
add_rule ".env"
add_rule ".env.local"
add_rule "*.keystore"
add_rule "*.jks"
add_rule "keystore.properties"
add_rule "android/.gradle/"
add_rule "android/build/"
add_rule "android/app/build/"
add_rule "android/local.properties"
add_rule "*.apk"
add_rule "*.aab"
ok ".gitignore جاهز"

# 2) تحقّق بلي المفاتيح ما راهمش متتبَّعين
if git rev-parse --git-dir >/dev/null 2>&1; then
  if git ls-files --error-unmatch nova-release.keystore >/dev/null 2>&1; then
    die "المفتاح nova-release.keystore متتبَّع فـ git! دير: git rm --cached nova-release.keystore"
  fi
fi

# 3) init + commit
if [ ! -d .git ]; then
  say "git init"
  git init -q
  git branch -M main 2>/dev/null || true
fi
say "نضيفو الملفات و نديرو commit"
git add -A
git -c user.name="${GIT_USER_NAME:-Nova AI}" -c user.email="${GIT_USER_EMAIL:-dev@novaai.app}" \
    commit -q -m "Nova AI web + android v1.6.0" 2>/dev/null && ok "commit دار" || say "ماكانش شي جديد باش نعمرو commit"

# 4) remote
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REPO"; ok "بدّلنا origin → $REPO"
else
  git remote add origin "$REPO"; ok "زدنا origin → $REPO"
fi

# 5) push
say "push (كيسوّلك على التوكن تاع GitHub)"
git push -u origin main && ok "الكود طلع لـ GitHub" || die "الـ push فشل — تأكّد من الريبو و التوكن"

# 6) Releases إلا كان gh CLI
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  say "gh موجود — نكرييو Release v1.6.0"
  gh release create v1.6.0 ~/Downloads/nova-ai-1.6.0.apk ~/Downloads/nova-ai-1.6.0.aab \
     --title "Nova AI 1.6.0" --notes "أول إصدار: targetSdk 36 · شريط أصلي · مشاركة · offline" 2>/dev/null \
     && ok "Release v1.6.0 طلع" || say "ما قدرتش نكريي Release — ديرو من الواجهة (Releases → Draft)"
else
  say "gh CLI ماكانش — دير الـ Release من الواجهة: Releases → Draft a new release → Tag v1.6.0"
fi

echo
ok "خلصنا. دك: Vercel → المشروع تاعك → Settings → Git → Connect Repository → اختار نفس الريبو"
say "المتغيّرات (env vars) ما كيتبدّلوش كي تربط ريبو فـ مشروع موجود — غير Deploy جديد."
