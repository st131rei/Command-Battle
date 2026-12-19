import { $ } from '../dom.js';

const VOLS = ['bgm', 'se', 'voice'];

export function bindSettings(ctx) {
  const { audio, updateSettings, nav, canEdit, cloud, saveTurn } = ctx;
  for (const k of VOLS) {
    $(`vol-${k}`).addEventListener('input', e => updateSettings({ ...ctx.settings, [k]: Number(e.target.value) / 100 }));
    $(`vol-${k}`).addEventListener('change', () => { if (k === 'se') audio.playSe('se-tap'); });
  }
  $('opt-muted').addEventListener('change', e => updateSettings({ ...ctx.settings, muted: e.target.checked }));
  $('btn-settings').addEventListener('click', () => nav.go('settings'));
  $('btn-account').addEventListener('click', () => { audio.playSe('se-tap'); if (canEdit()) cloud.openAccount(); });
  for (const id of ['turn-app', 'turn-key']) {
    $(id).addEventListener('change', () => saveTurn({ app: $('turn-app').value.trim(), key: $('turn-key').value.trim() }));
  }
}

export default {
  id: 'settings', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const { settings, loadTurn } = ctx;
    for (const k of VOLS) $(`vol-${k}`).value = Math.round(settings[k] * 100);
    $('opt-muted').checked = settings.muted;
    const t = loadTurn();
    $('turn-app').value = t.app;
    $('turn-key').value = t.key;
  },
};
