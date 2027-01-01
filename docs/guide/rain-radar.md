# Rain radar

The rain radar shows where it is raining now and in which direction the rain is moving, so you can decide
whether to wait, ride on or take shelter.

## Show the rain radar

![Desktop map with the rain radar: a band of rain west of the location in green, cyan and violet, the legend 'Rain radar · 22:30' at the top left with five colour steps from light to heavy and the line 'Wind aloft (≈3 km) toward ENE · 32 km/h · from your location', and an arrow pointing to the blue location dot with marks +1 h to +4 h.](images/rain-radar-desktop-light.png)

*The rain in this screenshot is made-up test data.*

1. Tap the cloud button at the bottom right. It turns blue.
2. The map zooms out to show the rain around you and the arrow.

What you see:

- **The radar image:** rain in five steps from light to very heavy: green, darker green, cyan, blue and
  violet. Areas without colour have no rain.
- **The legend** at the top left: **Rain radar** with the time of the radar image, the colour steps from
  **light** to **heavy**, and one line about the movement, for example
  **Rain moving toward NE · 25 km/h · from your location**.
- **The arrow** ends at your position. The marks **+1 h** to **+4 h** along it show where the rain is now
  that would reach you in 1 to 4 hours. Rain on the **+1 h** mark arrives in about an hour.

The POIs are hidden while the radar is on. Tap the cloud button again to switch it off: the POIs come back
and the map returns to where it was.

<img src="images/rain-radar-legend-phone-dark.png" width="320" alt="Phone in dark mode with the rain radar: the legend at the top with the colour steps and the line about the wind, below it the rain band and the arrow with the marks +2 h and +4 h and the label wind aloft.">

## Where the arrow comes from

- **Rain moving**: the app compares the latest radar images around you and measures how the rain moves.
- **Wind aloft (≈3 km)**: if there is too little rain nearby to measure, the arrow shows the wind at about
  3 km height, which steers rain clouds. The **+4 h** mark then says **wind aloft**.
- **Wind (10 m)**: if that is not available either, the wind near the ground. The **+4 h** mark then says
  **wind**.

The arrow starts at your GPS position. Without one it uses your last known position from the past hour, and
otherwise the center of the map; the legend then says **from map center**.

## Good to know

- The radar needs an internet connection. Without one you see **Rain radar needs an internet connection.**
  If the radar service does not answer, you see **Rain radar is unavailable right now.**
- The radar image updates every 5 minutes while the radar is on.
- The arrow is a straight-line estimate from the current movement, not a weather forecast. Showers can grow,
  fade or change direction.
- The radar is not available in the [3D view](3d-view.md): the cloud button is disabled there.
- Radar data: RainViewer. Wind: Open-Meteo.

---

Previous: [Sharing](sharing.md) · Next: [3D view](3d-view.md) · [Back to the guide](README.md)
