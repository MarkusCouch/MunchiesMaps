// Early bootstrap, loaded synchronously in <head>:
// - sets the theme class before the first paint (no flash of the wrong theme),
// - registers the service worker,
// - shows the offline indicator while the browser is offline.
(function() {
  const storedTheme = localStorage.getItem('theme');
  const isDark = storedTheme === 'dark';
  document.documentElement.classList.toggle('theme-dark', isDark);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  window.__themePreference = isDark ? 'dark' : 'light';
  window.__isDarkTheme = isDark;
})();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .then((registration) => {
      console.log("Service worker registered:", registration.scope);
    })
    .catch((err) => {
      console.warn("Service worker registration failed:", err);
    });

  navigator.serviceWorker.ready
    .then((registration) => {
      console.log("Service worker ready:", registration.scope);
    })
    .catch((err) => {
      console.warn("Service worker ready check failed:", err);
    });
}

window.addEventListener("DOMContentLoaded", () => {
  const indicator = document.getElementById("offlineIndicator");
  if (!indicator) return;

  const render = () => {
    indicator.classList.toggle("is-visible", navigator.onLine === false);
  };

  render();
  window.addEventListener("online", render);
  window.addEventListener("offline", render);
});
