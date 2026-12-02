#!/bin/sh
set -eu
if [ "$#" -ne 1 ] || [ ! -f "$1/app/models/userfile.rb" ]; then
  echo 'Pass the BrainPortal directory of a CBRAIN installation.' >&2
  exit 1
fi
portal=$1
overlay=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cp -R "$overlay/app/." "$portal/app/"
cp -R "$overlay/config/." "$portal/config/"
cp -R "$overlay/public/." "$portal/public/"
viewer="$portal/app/views/userfiles/cbrain_plugins/bids_dataset"
mkdir -p "$viewer"
cp "$overlay/explore-partial.html.erb" "$viewer/_bids_explore.html.erb"
