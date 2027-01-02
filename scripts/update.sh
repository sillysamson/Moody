#!/data/data/com.termux/files/usr/bin/bash
# Push the newest moodys*.zip from Download, wait for the build, and open the installer.
set -e
R=${1:-sillysamson/moody}
ZIP=$(ls -t /sdcard/Download/moodys*.zip 2>/dev/null | head -1)
[ -n "$ZIP" ] || { echo "No moodys*.zip in Download"; exit 1; }
echo "Using $ZIP"
rm -rf ~/moodys-clean && mkdir ~/moodys-clean && cd ~/moodys-clean
unzip -q "$ZIP" && cd moodys
git init -q -b main
git config user.name "${R%/*}"; git config user.email "${R%/*}@users.noreply.github.com"
git remote add origin "https://github.com/$R.git"
if git ls-remote --exit-code origin main >/dev/null 2>&1; then git fetch -q --depth 1 origin main; git reset -q origin/main; fi
git add -A && git commit -q --allow-empty -m "Moodys update"
git push -q -u origin main
RUN=
for i in $(seq 12); do sleep 5; RUN=$(gh run list -R "$R" --commit "$(git rev-parse HEAD)" -L 1 --json databaseId -q '.[0].databaseId'); [ -n "$RUN" ] && break; done
[ -n "$RUN" ] || { echo "No run found. Check the Actions tab."; exit 1; }
gh run watch "$RUN" -R "$R" --exit-status || { echo "=== BUILD FAILED, paste these lines: ==="; gh run view "$RUN" -R "$R" --log-failed | tail -40; exit 1; }
OUT=/sdcard/Download/Moodys/$RUN
mkdir -p "$OUT"
gh run download "$RUN" -R "$R" -n moodys-apk -D "$OUT"
termux-open "$(find "$OUT" -name '*.apk' | head -1)"      # opens Android's installer: tap Update
