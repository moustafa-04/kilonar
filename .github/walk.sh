#!/usr/bin/env bash
# Run by android.yml with an emulator open: installs the APK, walks through it with Maestro,
# and leaves the screenshots and the phone's log in walk/.
#   walk.sh kilonar.apk first-run restore tour
set -uo pipefail
apk=$1
shift

mkdir -p walk
adb logcat -c || true
adb logcat -v time > walk/logcat.txt 2> /dev/null &
trap 'kill %1' EXIT
adb install -r "$apk" || exit 1
for file in demo-*.json; do
  [ -e "$file" ] && adb push "$file" "/sdcard/Download/kilonar-$file"
done
# The file picker lists what the phone has scanned.
adb shell content call --uri content://media --method scan_volume --arg external_primary > /dev/null 2>&1 || true

failed=0
for flow in "$@"; do
  echo "::group::$flow"
  (cd walk && maestro test --debug-output "debug/$flow" --flatten-debug-output "../.maestro/$flow.yaml") || {
    failed=1
    echo "::error::$flow stopped"
    adb exec-out screencap -p > "walk/$flow-stopped.png"
    adb exec-out uiautomator dump /dev/tty > "walk/$flow-stopped.xml" 2>&1 || true
  }
  echo "::endgroup::"
done

# A crash that the walk survived counts too.
if grep -E "FATAL EXCEPTION|Fatal signal" walk/logcat.txt; then failed=1; fi
exit $failed
