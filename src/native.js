// Small bridge so the same code works in a browser/PWA and in the Android app.
import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

export async function exportFile(name, text) {
  if (isNative) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const res = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: res.uri, dialogTitle: 'Save your Astro backup' });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareText(title, text) {
  try {
    if (isNative) { const { Share } = await import('@capacitor/share'); await Share.share({ title, text }); return; }
    if (navigator.share) { await navigator.share({ title, text }); return; }
    await navigator.clipboard.writeText(text);
    alert('Progress copied to clipboard! Paste it anywhere to share.');
  } catch (e) {
    if (e?.name !== 'AbortError' && !/cancel/i.test(e?.message || '')) alert(text);
  }
}

// Android back button: close the top overlay before leaving the app.
if (isNative) {
  import('@capacitor/app').then(({ App }) => {
    App.addListener('backButton', () => {
      const open = document.querySelector('.modal-ov.open');
      if (open) return open.classList.remove('open');
      const ne = document.getElementById('note-editor');
      if (ne?.classList.contains('open')) return window.closeNoteEd?.();
      const fo = document.getElementById('focus-overlay');
      if (fo?.classList.contains('open')) return window.closeFocus?.();
      const cp = document.getElementById('chat-panel');
      if (cp?.classList.contains('open')) return window.toggleChat?.();
      App.minimizeApp();
    });
  });
}
