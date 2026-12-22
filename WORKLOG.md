# Work log

- 2026-12-22 Forked from Fourier Pictionary at 41751b8. Release v1.2.0 stays on the original repository.
- 2026-12-22 The Play button says Playing, with a light inset edge, while a round is running, and returns to Play when it stops. Checked in headless Edge: Play showed the label and edge, space paused it back to Play, and Autoscale stayed gray while Graphics stayed lit.
- 2026-12-22 Manage images says Close images, with a light inset edge, while the list is open, and the button column keeps its width. Checked in headless Edge: the label switched, the panel stopped about 39px short of the button, and a second click restored Manage images.
- 2026-12-22 Step back is dim at the first clear step, and Step forward is dim when the picture is whole. Checked glassCanStep against glassStep in node, and in headless Edge: Step back was gray and ignored a click at 1%, a forward step lit Step back at 2%, and Step forward was gray at 100% while the answer stayed hidden.
- 2026-12-22 The Play button says Replay when the picture is whole, and the next click starts again from the beginning. Checked in headless Edge: it stayed Play at 1% and at 40%, said Replay at 100% with Step forward dim and the answer hidden, and a click showed Playing while the round restarted at 1%.
- 2026-12-22 Reveal says Revealed while the fog is gone. A second click paints the fog again and hides the answer. A stalled run left this uncommitted. running is cleared on the way back so the button cannot stay on Playing. Reviewed the reveal path in Play.html. Not rechecked in Edge.
