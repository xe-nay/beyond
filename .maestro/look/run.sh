# On the runner, with the app installed on $DEVICE: writes the state, looks at every drawing and at Compare, and keeps what
# iOS holds on screen as text (each view, its place, whether it is hidden) beside the pictures.
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
APP=app.beyond.fitness; HERE=.maestro/look; OUT=maestro-output; mkdir -p $OUT
xcrun simctl launch "$DEVICE" $APP > /dev/null; sleep 12; xcrun simctl terminate "$DEVICE" $APP; sleep 1
node $HERE/state.mjs "$(xcrun simctl get_app_container "$DEVICE" $APP data)"
look() { maestro --device "$DEVICE" test "$HERE/$1.yaml" --test-output-dir $OUT 2>&1 | tee "$OUT/$1.log"; return "${PIPESTATUS[0]}"; }
views() {
  PID=$(xcrun simctl spawn "$DEVICE" launchctl list | awk -v a=$APP '$3 ~ a {print $1}' | head -1)
  timeout 90 lldb -p "$PID" --batch -o 'expr -l objc -O -- (NSString *)[(UIView *)[[(UIApplication *)[UIApplication sharedApplication] windows] firstObject] recursiveDescription]' > "$OUT/views-$1.txt" 2>&1 || true
}
BAD=0
look cards || look cards || BAD=1
views push
look more || BAD=1
views last
look compare || BAD=1
exit $BAD
