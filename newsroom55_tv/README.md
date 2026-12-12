# Newsroom55 TV (prototype)
The TV port (3080/TCP by default) is a read-only proxy for the dedicated
`/chalet` page in the main Newsroom55 add-on. The regular Board stays on its
existing URL and keeps its existing controls. The TV uses at most four playable,
enabled HLS channels from the catalogue and unlocks audio using the
remote. The TV reads a limited projection of the shared Newsroom state and never receives Board-only commands or doorbell events. Select Audio once using the Fire TV remote, then use the authenticated iPhone remote for channel, layout, mute and TV volume.

Do not enroll a TV into a permissive tailnet. Before approval/enrollment, tag
the Fire TV separately and confirm that no wildcard rule gives it general
connectivity. Grant the TV only TCP 3080 on the existing Home Assistant Pi;
do not grant it TCP 80, 443, or 3000, or any subnet routes. Test the final
effective policy for both TV and the owner's existing devices before switching.
The TV-only gateway uses the Tailscale encrypted tunnel over this private
address and needs no port forward or Tailscale Funnel. The add-on also listens
on the LAN; normal host/router LAN policies apply.

Prerequisites on Home Assistant: deploy the validated build with the new
`/chalet` route, then install the TV gateway. Keep this add-on separate from
the main app. Confirm Supervisor DNS name `homeassistant` reaches the existing
Newsroom55 add-on host port 3000 from inside the new container. Port 3080 is a
proposed binding; check it is free before install. The TV endpoint is only
ready when tested on the target device and the Home Assistant/Board ports
fail for the tagged Fire TV. Do not restart Core or publish home credentials.

Run the local gateway tests with `node --test newsroom55_tv/gateway.test.mjs`.
