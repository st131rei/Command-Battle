export function setTeamWarning(box, warning) {
  box.classList.toggle('warn', Boolean(warning));
  box.textContent = warning;
}

export function refreshHomeTeam(box, render) {
  if (!box.classList.contains('warn')) render();
}
