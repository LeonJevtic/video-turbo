'use strict';
// Puts a video into the about:blank iframe from the outside, as some players do.
(() => {
  const doc = document.getElementById('blank').contentDocument;
  const video = doc.createElement('video');
  video.id = 'blank-video';
  video.muted = true;
  video.preload = 'auto';
  video.src = new URL('/media/tone.wav?blank', location.href).href;
  doc.body.append(video);
})();
