export { applyTwemoji };

// Parse once on load, then re-parse after dynamic renders
function applyTwemoji(root) {
  if (!window.twemoji || !root) return;
  twemoji.parse(root || document.body, {
    base: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/',
    folder: 'svg',
    ext: '.svg',
    callback: function(icon, options) {
      return ''.concat(options.base, options.folder, '/', icon, options.ext);
    }
  });
}
