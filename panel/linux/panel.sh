#!/bin/sh
# Reopens the panel if it closes. Waits longer after repeated crashes.
wait=2
while :; do
  start=$(date +%s)
  /opt/coral-panel/coral-panel --ozone-platform=wayland --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy
  if [ $(($(date +%s) - start)) -gt 60 ]; then wait=2; elif [ "$wait" -lt 60 ]; then wait=$((wait * 2)); fi
  sleep "$wait"
done
