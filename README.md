# Elemental Arena

The browser game is published at <https://maltcevms.github.io/game/>.

## Multiplayer signaling

The game uses a PeerJS signaling server hosted separately from GitHub Pages. The Render blueprint in `render.yaml` deploys the pinned PeerJS server image and allows the GitHub Pages origin.

Deploy it from [Render](https://render.com/deploy?repo=https://github.com/MaltcevMS/game). After the service is live, both players can use the game link above. The default service hostname is `maltcevms-elemental-arena-peer.onrender.com`. If Render assigns a different hostname, add it to the game URL as `?peerServer=your-service.onrender.com`.

The Render free plan may spin down while idle, so the first connection after inactivity can take a little longer.

## Scenes

The host can open the **Scenes** explorer to search and switch the shared game area. Scene definitions are listed in `SCENES` in `index.html`; add a scene there and handle its appearance in `draw()` to extend the explorer. Scene changes are broadcast by the host, so connected players transition together without reconnecting.
