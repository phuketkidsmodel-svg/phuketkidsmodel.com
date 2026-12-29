(() => {
  const gallery = document.querySelector('.kid-can-do-gallery');
  if (!gallery) return;

  const dialog = gallery.querySelector('dialog');
  if (typeof dialog.showModal !== 'function') return;

  const thumbnails = Array.from(gallery.querySelectorAll('.kid-can-do-thumb'));
  const enlarged = dialog.querySelector('.kid-can-do-enlarged');
  const caption = dialog.querySelector('.kid-can-do-caption');
  const count = dialog.querySelector('.kid-can-do-count');
  let current = 0;
  let opener;
  let touchStart;

  function showPhoto(index) {
    current = (index + thumbnails.length) % thumbnails.length;
    const photo = thumbnails[current];
    const thumbnail = photo.querySelector('img');
    enlarged.src = photo.href;
    enlarged.alt = thumbnail.alt;
    caption.textContent = thumbnail.alt;
    count.textContent = `${current + 1} / ${thumbnails.length}`;
  }

  thumbnails.forEach((photo, index) => {
    photo.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      opener = photo;
      showPhoto(index);
      dialog.showModal();
    });
  });

  dialog.querySelectorAll('[data-photo-step]').forEach((button) => {
    button.addEventListener('click', () => showPhoto(current + Number(button.dataset.photoStep)));
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    showPhoto(current + (event.key === 'ArrowRight' ? 1 : -1));
  });
  enlarged.addEventListener('touchstart', (event) => {
    touchStart = event.touches.length === 1 ? event.touches[0] : undefined;
  }, { passive: true });
  enlarged.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const horizontal = touch.clientX - touchStart.clientX;
    const vertical = touch.clientY - touchStart.clientY;
    touchStart = undefined;
    if (Math.abs(horizontal) > 48 && Math.abs(horizontal) > Math.abs(vertical)) {
      showPhoto(current + (horizontal < 0 ? 1 : -1));
    }
  }, { passive: true });
  enlarged.addEventListener('touchcancel', () => { touchStart = undefined; });
  dialog.addEventListener('close', () => opener.focus());
})();
