#!/data/data/com.termux/files/usr/bin/bash
# Run ONCE in Termux. Creates your permanent signing key and stores it as a GitHub secret.
set -e
REPO=${1:-sillysamson/moody}
pkg install -y openjdk-17 gh
mkdir -p ~/moodys-key && cd ~/moodys-key
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Moodys"
base64 -w0 debug.keystore | gh secret set DEBUG_KEYSTORE_B64 -R "$REPO"
echo "Done. Keep a private copy of ~/moodys-key/debug.keystore: without it you would have to reinstall once more."
