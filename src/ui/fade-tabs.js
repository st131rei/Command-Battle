// タブの列に続きがあるときだけ、下の端をぼかす(一番下まで来たら外す)
export function fadeTabs(box) {
  const f = () => box.classList.toggle('more', box.scrollHeight - box.scrollTop - box.clientHeight > 2);
  box.onscroll = f; f();
}
