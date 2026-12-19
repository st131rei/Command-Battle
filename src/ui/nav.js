// menu を積むときだけ下の画面を保持する。
export function createNav({ screens, render, ctx, canNavigate = () => true }) {
  const stack = [];
  const top = () => stack.at(-1);
  const current = () => top()?.route;
  const entry = (id, params = {}) => ({ route: { id, params }, active: false });

  function close(frame) {
    if (!frame?.active) return;
    frame.active = false;
    frame.view?.close?.();
    frame.view = null;
  }

  function display() {
    const frame = top();
    const { id, params } = frame.route;
    const screen = screens[id];
    render(screen, { tab: stack[0].route.id, canBack: stack.length > 1 });
    if (!frame.active) {
      frame.active = true;
      frame.view = screen.open(params, ctx);
    } else if ('pending' in frame) {
      const save = frame.pending;
      delete frame.pending;
      update(frame, save);
    }
  }

  function update(frame, save) {
    if (frame.view?.refresh) frame.view.refresh(save);
    else {
      close(frame);
      display();
    }
  }

  function go(id, params) {
    if (!canNavigate(id)) return;
    if (id !== 'menu') close(top());
    stack.push(entry(id, params));
    display();
  }

  return {
    current, go,
    tab(id, params) {
      if (!canNavigate(id)) return;
      while (stack.length) close(stack.pop());
      go(id, params);
    },
    back() {
      if (top()?.view?.handleBack?.()) return;
      if (stack.length < 2) return;
      close(stack.pop());
      display();
    },
    replace(id, params) {
      if (!canNavigate(id)) return;
      close(stack.pop());
      go(id, params);
    },
    saveChanged(save, refreshCurrent = true) {
      for (const frame of stack) {
        if (!frame.active) continue;
        if (frame === top()) { if (refreshCurrent) update(frame, save); }
        else frame.pending = save;
      }
    },
  };
}
