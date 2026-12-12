// Opacity bar: sliders for the banner, the background picture and the day cards,
// in a strip under the top bar so everything they change stays visible.
// Opened from Settings > Background and Images > Change Opacity.

const OpacityBar = (() => {
  const $ = (id) => document.getElementById(id);
  const bar = $('opacity-bar');

  const isOpen = () => !bar.classList.contains('hidden');

  function render() {
    const { art, cards, banner } = Store.settings();
    $('banner-opacity').value = banner.opacity;
    $('banner-opacity').disabled = banner.mode === 'off';
    $('banner-opacity-value').textContent = banner.mode === 'off' ? 'Banner is off' : `${banner.opacity}%`;
    $('art-opacity').value = art.opacity;
    $('art-opacity').disabled = !art.enabled;
    $('art-opacity-value').textContent = art.enabled ? `${art.opacity}%` : 'Pictures are off';
    $('card-opacity').value = cards.opacity;
    $('card-opacity-value').textContent = `${cards.opacity}%`;
  }

  function open() {
    showView('day');
    bar.classList.remove('hidden');
    render();
    DayView.render({ animate: false }); // the cards have a little less room now
    $(Store.settings().art.enabled ? 'art-opacity' : 'card-opacity').focus();
  }
  function close() {
    bar.classList.add('hidden');
    DayView.render({ animate: false });
    if (document.activeElement) document.activeElement.blur(); // so the arrow keys change day again
  }

  function init() {
    $('art-opacity').addEventListener('input', (e) => Store.updateArtSettings({ opacity: Number(e.target.value) }));
    $('card-opacity').addEventListener('input', (e) => Store.updateCardSettings({ opacity: Number(e.target.value) }));
    $('banner-opacity').addEventListener('input', (e) => Store.updateBannerSettings({ opacity: Number(e.target.value) }));
    $('opacity-done').addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen() && !document.querySelector('.modal:not(.hidden)')) close();
    });
    Store.onSettingsChange(() => { if (isOpen()) render(); });
  }

  return { init, open, close, isOpen };
})();
