import { loadSave, writeSave, newerSaved, SAVE_KEY, SAVE_VERSION } from '../game/save.js';
import { saveDiffers, saveResult } from '../game/sync.js';

export function createSaveGateway({ storage, getSave, apply, canEdit, drawWallet, send, notify, received, warn }) {
  function commit(source, next, refreshCurrent = true) {
    const local = source === 'local';
    if (local && !canEdit()) return saveResult({ blocked: true });
    // 新しい版のページで保存されている: この古いページは知らない項目を落としているので、変えず・クラウドへも送らない(読み込み直してもらう)
    if (local && (next.v > SAVE_VERSION || newerSaved(storage))) return saveResult({ written: false, newer: true });
    const prev = getSave();
    const changed = saveDiffers(prev, next);
    if (source === 'cloud') received(changed);
    apply(next);
    if (local) {
      drawWallet();
      send(prev, next);
    }
    const written = source === 'tab' || writeSave(storage, next);
    if (!local) drawWallet();
    if (changed) notify(next, refreshCurrent);
    return saveResult({ written, newer: !written && (next.v > SAVE_VERSION || newerSaved(storage)) });
  }

  function update(source, next, refreshCurrent) {
    const result = commit(source, next, refreshCurrent);
    if (!result.ok || result.warning) warn(result.reason ?? result.warning, source);
    return result;
  }

  return {
    setSave: (next, refreshCurrent = false) => update('local', next, refreshCurrent),
    replaceSave: next => update('cloud', next),
    onStorage: e => {
      if (e.key === SAVE_KEY) return update('tab', loadSave(storage));
    },
  };
}
